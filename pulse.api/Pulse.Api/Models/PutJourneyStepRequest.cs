namespace Pulse.Api.Models
{
    public record PutJourneyStepRequest(string[] MetricTypeIds, bool StatsOnly);

}
