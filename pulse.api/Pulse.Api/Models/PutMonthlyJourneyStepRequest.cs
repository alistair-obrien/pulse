namespace Pulse.Api.Models;

public record MonthlySnapshot(string ImageUrl);
public record MonthlyStat(double value, double? change, double? goal);

public record PutMonthlyJourneyStepRequest(
    string Reflection,
    MonthlySnapshot[] Snapshots,
    int? Steps,
    double? AverageSleep,
    int? WorkoutCount,
    Dictionary<string, MonthlyStat>? MonthlyReport);
