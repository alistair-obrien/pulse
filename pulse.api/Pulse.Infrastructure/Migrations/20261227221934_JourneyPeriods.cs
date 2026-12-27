using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pulse.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class JourneyPeriods : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_JourneySteps_UserId_Date_Monthly",
                table: "JourneySteps");

            migrationBuilder.RenameColumn(name: "Monthly", table: "JourneySteps", newName: "Period");
            migrationBuilder.Sql("""
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" DROP DEFAULT;
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" TYPE integer
                    USING (CASE WHEN "Period" THEN 1 ELSE 0 END);
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" SET DEFAULT 0;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_JourneySteps_UserId_Date_Period",
                table: "JourneySteps",
                columns: new[] { "UserId", "Date", "Period" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_JourneySteps_UserId_Date_Period",
                table: "JourneySteps");

            migrationBuilder.Sql("""
                DO $guard$
                BEGIN
                    IF EXISTS (SELECT 1 FROM "JourneySteps" WHERE "Period" NOT IN (0, 1)) THEN
                        RAISE EXCEPTION 'Quarterly or yearly entries cannot be represented by the previous schema';
                    END IF;
                END;
                $guard$;
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" DROP DEFAULT;
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" TYPE boolean USING ("Period" = 1);
                ALTER TABLE "JourneySteps" ALTER COLUMN "Period" SET DEFAULT false;
                """);
            migrationBuilder.RenameColumn(name: "Period", table: "JourneySteps", newName: "Monthly");

            migrationBuilder.CreateIndex(
                name: "IX_JourneySteps_UserId_Date_Monthly",
                table: "JourneySteps",
                columns: new[] { "UserId", "Date", "Monthly" },
                unique: true);
        }
    }
}
