using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pulse.Api.Models;
using Pulse.Domain.Models;
using Pulse.Infrastructure;
using System.Text.Json;

namespace Pulse.Api.Controllers
{
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class MetricsController : PulseController
    {
        public MetricsController(PulseDbContext db) : base(db) { }

        [HttpGet("month/{date}")]
        public Task<IActionResult> GetMonth(DateOnly date) => GetReport(date, 1, "MonthlyReflection");

        [HttpGet("quarter/{date}")]
        public Task<IActionResult> GetQuarter(DateOnly date) => GetReport(date, 3, "QuarterlyReflection");

        [HttpGet("year/{date}")]
        public Task<IActionResult> GetYear(DateOnly date) => GetReport(date, 12, "YearlyReflection");

        private async Task<IActionResult> GetReport(DateOnly date, int months, string reflection)
        {
            if (date.Year is < 2 or > 9998) return BadRequest();
            var first = new DateOnly(date.Year, (date.Month - 1) / months * months + 1, 1);
            var end = first.AddMonths(months);
            var previous = first.AddMonths(-months);
            string[] ids = [reflection, "Steps", "Sleep", "Activities", "Weight", "RestingHeartRate",
                "Nutrition_Calories", "Nutrition_Protein", "Nutrition_Carbs", "Nutrition_Fat"];
            var range = _db.Metrics.Where(x => x.UserId == UserId && x.Date >= previous && x.Date < end);
            var metrics = await range
                .Where(x => ids.Contains(x.MetricTypeId) ||
                    (months > 1 && x.MetricTypeId == "MonthlyReflection") ||
                    (months == 12 && x.Date >= first && x.MetricTypeId == "QuarterlyReflection") ||
                    (months == 1 && x.Date >= first && (x.MetricTypeId == "Reflection" || x.MetricTypeId == "Snapshots")))
                .Select(x => new { x.Date, x.MetricTypeId, x.JsonValue })
                .ToListAsync();

            // Keep longer reports bounded to one day of photos per month.
            if (months > 1)
            {
                var photos = range.Where(x => x.Date >= first && x.MetricTypeId == "Snapshots");
                var dates = (await photos.Select(x => x.Date).ToListAsync())
                    .GroupBy(date => date.Month).Select(group => group.Min()).ToArray();
                metrics.AddRange(await photos.Where(x => dates.Contains(x.Date))
                    .Select(x => new { x.Date, x.MetricTypeId, x.JsonValue }).ToListAsync());
            }

            return Ok(metrics.GroupBy(x => x.Date).ToDictionary(
                day => day.Key,
                day => day.ToDictionary(x => x.MetricTypeId, x => JsonSerializer.Deserialize<JsonElement>(x.JsonValue))));
        }

        [HttpGet("{date}/{metricId}")]
        public async Task<IActionResult> Get(DateOnly date, string metricId)
        {
            var metric = await _db.Metrics.FirstOrDefaultAsync(m =>
                m.UserId == UserId &&
                m.Date == date &&
                m.MetricTypeId == metricId);

            if (metric == null)
                return NotFound();

            return Ok(metric.JsonValue);
        }

        [HttpGet("{date}")]
        public async Task<IActionResult> Get(DateOnly date)
        {
            Console.WriteLine("Get " + date.ToString());

            var metrics = await _db.Metrics
                .Where(
                    m => m.UserId == UserId &&
                    m.Date == date)
                .ToListAsync();

            if (metrics.Count == 0)
                return NotFound();

            return Ok(metrics.ToDictionary(
               m => m.MetricTypeId,
               m => JsonSerializer.Deserialize<JsonElement>(m.JsonValue)
           ));
        }

        [HttpPut("{date}/{metricId}")]
        public async Task<IActionResult> Put(
            DateOnly date,
            string metricId,
            PutMetricRequest request)
        {
            bool isEmpty = IsEmpty(request.MetricData);

            var metric = await _db.Metrics.FirstOrDefaultAsync(m =>
                m.UserId == UserId &&
                m.Date == date &&
                m.MetricTypeId == metricId);

            if (isEmpty)
            {
                if (metric != null)
                {
                    _db.Metrics.Remove(metric);
                    await _db.SaveChangesAsync();
                }

                return Ok(new PutMetricResponse());
            }

            if (metric == null)
            {
                metric = new Metric
                {
                    UserId = UserId,
                    Date = date,
                    MetricTypeId = metricId
                };

                _db.Metrics.Add(metric);
            }

            metric.JsonValue = JsonSerializer.Serialize(request.MetricData);
            metric.UpdatedUtc = DateTime.UtcNow;

            await _db.SaveChangesAsync();

            return Ok(new PutMetricResponse());
        }

        private static bool IsEmpty(object? value)
        {
            if (value is null)
                return true;

            if (value is JsonElement json)
            {
                switch (json.ValueKind)
                {
                    case JsonValueKind.Null:
                    case JsonValueKind.Undefined:
                        return true;

                    case JsonValueKind.String:
                        return string.IsNullOrWhiteSpace(json.GetString());

                    case JsonValueKind.Number:
                        return json.TryGetDouble(out var d) && d == 0;

                    case JsonValueKind.Array:
                        return json.GetArrayLength() == 0;

                    case JsonValueKind.Object:
                        return !json.EnumerateObject().Any();
                }
            }

            return false;
        }
    }
}
