using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pulse.Api.Models;
using Pulse.Domain.Models;
using Pulse.Infrastructure;
using System.Text.Json;

namespace Pulse.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class JourneyStepsController : PulseController
{
    private const int PageSize = 50;
    private static readonly string[] SharedStats = [
        "Activities", "Sleep", "Steps", "RestingHeartRate",
        "Nutrition_Calories", "Nutrition_Protein", "Nutrition_Carbs", "Nutrition_Fat"
    ];

    public JourneyStepsController(PulseDbContext db) : base(db)
    {
    }

    [HttpGet("{page:int}")]
    public async Task<IActionResult> Get(int page, [FromQuery] DateOnly? date, [FromQuery] bool monthly = false,
        [FromQuery] JourneyPeriod period = JourneyPeriod.Day)
    {
        if (monthly) period = JourneyPeriod.Month;
        var query = _db.JourneySteps.Where(x => x.Period == period);
        if (date.HasValue)
            query = query.Where(x => x.Date == date.Value);

        var count = await query.CountAsync();
        var journeySteps = await query
            .Include(x => x.Metrics)
            .OrderByDescending(x => x.Date)
            .ThenBy(x => x.Id)
            .Skip(page * PageSize)
            .Take(PageSize)
            .ToListAsync();

        var userIds = journeySteps
            .Select(x => x.UserId)
            .Distinct()
            .ToList();

        var users = await _db.Users
            .Where(x => userIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id);

        var records = new List<JourneyStepRecord>();

        foreach (var journeyStep in journeySteps)
        {
            var likes = await _db.JourneyLikes
                .Where(x => x.JourneyStepId == journeyStep.Id)
                .ToListAsync();

            var liked = likes.Any(x => x.LikedByUserId == UserId);

            var metricData = journeyStep.Metrics
                .Where(x => x.MetricTypeId is "Reflection" or "Snapshots" || SharedStats.Contains(x.MetricTypeId)
                    || journeyStep.Period != JourneyPeriod.Day && x.MetricTypeId is "AverageSleep" or "WorkoutCount" or "MonthlyReport" or "Report")
                .Select(ToSharedMetric)
                .ToArray();

            var user = users[journeyStep.UserId];

            records.Add(new JourneyStepRecord(
                id: journeyStep.Id,
                userId: journeyStep.UserId,
                published: true,
                date: journeyStep.Date,
                userName: user.DisplayName ?? "",
                userProfilePicture: user.ProfileImage ?? "",
                liked: liked,
                likesCount: likes.Count,
                comments: [],
                metricData: metricData));
        }

        return Ok(new GetMetricResponse(
            page,
            pages: (count + PageSize - 1) / PageSize,
            records));
    }

    // Activity and sleep logs also contain private notes. Only expose the fields shown in Journey.
    private record SharedActivity(string type, double duration);
    private record SharedSleep(double sleepHours);

    private static JourneyMetricRecord ToSharedMetric(JourneyStepMetric metric)
    {
        var value = metric.MetricTypeId switch
        {
            "Activities" => JsonSerializer.SerializeToElement(JsonSerializer.Deserialize<SharedActivity[]>(metric.JsonValue)),
            "Sleep" => JsonSerializer.SerializeToElement(JsonSerializer.Deserialize<SharedSleep[]>(metric.JsonValue)),
            _ => JsonSerializer.Deserialize<JsonElement>(metric.JsonValue)
        };
        return new JourneyMetricRecord(metric.MetricTypeId, value);
    }

    // Returns the journey step for the user from date
    [HttpGet("{date}")]
    public async Task<IActionResult> Get(DateOnly date, [FromQuery] bool monthly = false,
        [FromQuery] JourneyPeriod period = JourneyPeriod.Day)
    {
        if (monthly) period = JourneyPeriod.Month;
        var journeyStep = await _db.JourneySteps
            .Include(x => x.Metrics)
            .SingleOrDefaultAsync(x =>
                x.UserId == UserId &&
                x.Period == period &&
                x.Date == date);

        if (journeyStep == null)
            return Ok(null);

        var metricData = journeyStep.Metrics
            .Select(x => new JourneyMetricRecord(
                metricTypeId: x.MetricTypeId,
                value: JsonSerializer.Deserialize<JsonElement>(x.JsonValue)))
            .ToArray();

        return Ok(new
        {
            journeyStep = new JourneyStepRecord(
                id: journeyStep.Id,
                userId: journeyStep.UserId,
                published: true,
                date: journeyStep.Date,
                userName: "",
                userProfilePicture: "",
                liked: false,
                likesCount: 0,
                comments: [],
                metricData: metricData)
        });
    }

    [HttpPut("{date}/monthly")]
    public Task<IActionResult> PutMonthly(DateOnly date, PutReportJourneyStepRequest request) =>
        PublishReport(date, JourneyPeriod.Month, request);

    [HttpPut("{date}/quarterly")]
    public Task<IActionResult> PutQuarterly(DateOnly date, PutReportJourneyStepRequest request) =>
        PublishReport(date, JourneyPeriod.Quarter, request);

    [HttpPut("{date}/yearly")]
    public Task<IActionResult> PutYearly(DateOnly date, PutReportJourneyStepRequest request) =>
        PublishReport(date, JourneyPeriod.Year, request);

    private async Task<IActionResult> PublishReport(DateOnly date, JourneyPeriod period, PutReportJourneyStepRequest request)
    {
        if (date.Day != 1 || (period == JourneyPeriod.Quarter && (date.Month - 1) % 3 != 0) ||
            (period == JourneyPeriod.Year && date.Month != 1) || string.IsNullOrWhiteSpace(request.Reflection))
            return BadRequest("A reflection and the first date of the period are required.");

        var report = request.Report ?? request.MonthlyReport;
        if (report != null && report.Any(pair =>
            pair.Value == null || pair.Value.value < 0 ||
            pair.Key is not ("height" or "weight" or "bodyFat" or "visceralFat" or
                "calories" or "protein" or "carbs" or "fat" or "sleep" or "restingHeartRate" or
                "steps" or "distance" or "workouts")))
            return BadRequest("Invalid report stat.");

        var step = await _db.JourneySteps
            .Include(x => x.Metrics)
            .SingleOrDefaultAsync(x => x.UserId == UserId && x.Period == period && x.Date == date);
        if (step == null)
        {
            step = new JourneyStep { UserId = UserId, Date = date, Period = period };
            _db.JourneySteps.Add(step);
        }
        else
        {
            _db.JourneyStepMetrics.RemoveRange(step.Metrics);
            step.Metrics.Clear();
        }

        // The private source entries are never copied into the feed.
        void AddMetric(string id, object? value)
        {
            if (value == null) return;
            step.Metrics.Add(new JourneyStepMetric
            {
                JourneyStepId = step.Id,
                MetricTypeId = id,
                JsonValue = JsonSerializer.Serialize(value)
            });
        }

        AddMetric("Reflection", request.Reflection);
        if (request.Snapshots.Length > 0)
            AddMetric("Snapshots", request.Snapshots.Select(x => new { imageUrl = x.ImageUrl }));
        AddMetric("Steps", request.Steps);
        AddMetric("AverageSleep", request.AverageSleep);
        AddMetric("WorkoutCount", request.WorkoutCount);
        if (report?.Count > 0)
            AddMetric(period == JourneyPeriod.Month ? "MonthlyReport" : "Report", report);
        await _db.SaveChangesAsync();
        return Ok(new PutJourneyStepResponse());
    }

    [HttpPut("{date}")]
    public Task<IActionResult> Put(DateOnly date) => Publish(date, null);

    [HttpPut("{date}/shared")]
    public Task<IActionResult> Put(DateOnly date, PutJourneyStepRequest request) => Publish(date, request);

    private async Task<IActionResult> Publish(DateOnly date, PutJourneyStepRequest? request)
    {
        var journeyStep = await _db.JourneySteps
            .Include(x => x.Metrics)
            .SingleOrDefaultAsync(x =>
                x.UserId == UserId &&
                x.Period == JourneyPeriod.Day &&
                x.Date == date);

        var statsOnly = request?.StatsOnly == true;
        if (statsOnly && journeyStep == null)
            return NotFound();

        var query = _db.Metrics.Where(x => x.UserId == UserId && x.Date == date &&
            x.MetricTypeId != "MonthlyReflection" && x.MetricTypeId != "QuarterlyReflection" && x.MetricTypeId != "YearlyReflection");
        if (request != null)
        {
            var ids = request.MetricTypeIds.Intersect(SharedStats).ToHashSet();
            if (!statsOnly)
                ids.UnionWith(["Reflection", "Snapshots"]);

            query = query.Where(x => ids.Contains(x.MetricTypeId));
        }
        else if (journeyStep != null)
        {
            // Older clients updating a post must respect its existing sharing choices.
            var ids = journeyStep.Metrics.Select(x => x.MetricTypeId).ToArray();
            query = query.Where(x => ids.Contains(x.MetricTypeId));
        }

        var metrics = await query.ToListAsync();
        if (journeyStep == null)
        {
            journeyStep = new JourneyStep
            {
                UserId = UserId,
                Date = date
            };

            _db.JourneySteps.Add(journeyStep);
        }
        else
        {
            var previous = journeyStep.Metrics.Where(x => !statsOnly ||
                (x.MetricTypeId != "Reflection" && x.MetricTypeId != "Snapshots")).ToList();
            _db.JourneyStepMetrics.RemoveRange(previous);
            foreach (var metric in previous)
                journeyStep.Metrics.Remove(metric);
        }

        if (request != null && metrics.Count == 0 && journeyStep.Metrics.Count == 0)
            return BadRequest("Select at least one item to share.");

        foreach (var metric in metrics)
        {
            journeyStep.Metrics.Add(new JourneyStepMetric
            {
                JourneyStepId = journeyStep.Id,
                MetricTypeId = metric.MetricTypeId,
                JsonValue = metric.JsonValue,
            });
        }

        await _db.SaveChangesAsync();

        return Ok(new PutJourneyStepResponse());
    }

    [HttpPut("{journeyStepId:int}/like")]
    public async Task<IActionResult> Put(int journeyStepId)
    {
        var like = await _db.JourneyLikes
            .SingleOrDefaultAsync(x =>
                x.JourneyStepId == journeyStepId &&
                x.LikedByUserId == UserId);

        if (like != null)
        {
            _db.JourneyLikes.Remove(like);
            await _db.SaveChangesAsync();

            return Ok(new { liked = false });
        }

        _db.JourneyLikes.Add(new JourneyLike
        {
            JourneyStepId = journeyStepId,
            LikedByUserId = UserId
        });

        await _db.SaveChangesAsync();

        return Ok(new { liked = true });
    }

    [HttpDelete("{date}")]
    public async Task<IActionResult> Delete(DateOnly date, [FromQuery] bool monthly = false,
        [FromQuery] JourneyPeriod period = JourneyPeriod.Day)
    {
        if (monthly) period = JourneyPeriod.Month;
        var journeyStep = await _db.JourneySteps
            .SingleOrDefaultAsync(x =>
                x.UserId == UserId &&
                x.Period == period &&
                x.Date == date);

        if (journeyStep == null)
            return NotFound();

        _db.JourneySteps.Remove(journeyStep);

        await _db.SaveChangesAsync();

        return NoContent();
    }
}
