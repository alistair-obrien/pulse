namespace Pulse.Api.Models;

public record MonthlySnapshot(string ImageUrl);

public record PutMonthlyJourneyStepRequest(
    string Reflection,
    MonthlySnapshot[] Snapshots,
    int? Steps,
    double? AverageSleep,
    int? WorkoutCount);
