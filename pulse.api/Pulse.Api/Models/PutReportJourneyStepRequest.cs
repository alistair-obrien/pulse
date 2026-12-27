namespace Pulse.Api.Models;

public record ReportSnapshot(string ImageUrl);
public record ReportStat(double value, double? change, double? goal);

public record PutReportJourneyStepRequest(
    string Reflection,
    ReportSnapshot[] Snapshots,
    int? Steps,
    double? AverageSleep,
    int? WorkoutCount,
    Dictionary<string, ReportStat>? Report,
    Dictionary<string, ReportStat>? MonthlyReport);
