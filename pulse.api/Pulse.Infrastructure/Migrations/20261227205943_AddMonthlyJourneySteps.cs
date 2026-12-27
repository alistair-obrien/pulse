using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Pulse.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddMonthlyJourneySteps : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_JourneySteps_UserId_Date",
                table: "JourneySteps");

            migrationBuilder.AddColumn<bool>(
                name: "Monthly",
                table: "JourneySteps",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_JourneySteps_UserId_Date_Monthly",
                table: "JourneySteps",
                columns: new[] { "UserId", "Date", "Monthly" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_JourneySteps_UserId_Date_Monthly",
                table: "JourneySteps");

            migrationBuilder.DropColumn(
                name: "Monthly",
                table: "JourneySteps");

            migrationBuilder.CreateIndex(
                name: "IX_JourneySteps_UserId_Date",
                table: "JourneySteps",
                columns: new[] { "UserId", "Date" },
                unique: true);
        }
    }
}
