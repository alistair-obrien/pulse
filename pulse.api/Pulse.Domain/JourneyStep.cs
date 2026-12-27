namespace Pulse.Domain.Models;

public enum JourneyPeriod { Day = 0, Month = 1, Quarter = 2, Year = 3 }

public class JourneyStep
{
    public int Id { get; set; }
    public required string UserId { get; set; }
    public required DateOnly Date { get; set; }
    public JourneyPeriod Period { get; set; }
    public ICollection<JourneyStepMetric> Metrics { get; set; } = [];
}
