import { ICONS } from "./ICONS";

// Shared by the compact metrics and the illustrated activity sets.
const WORKOUT_ICONS: Record<string, { iconClass: string; aliases: string[] }> = {
    strengthTraining: { iconClass: ICONS.Strength, aliases: ["weightlifting", "functionalStrengthTraining", "traditionalStrengthTraining", "calisthenics"] },
    walking: { iconClass: "ri-walk-fill", aliases: [] },
    running: { iconClass: "ri-run-fill", aliases: ["runningTreadmill"] },
    swimming: { iconClass: ICONS.Swimming, aliases: ["swimmingPool", "swimmingOpenWater", "waterFitness", "scubaDiving", "surfing"] },
    hiking: { iconClass: "ri-landscape-fill", aliases: ["climbing", "rockClimbing", "snowshoeing"] },
    cycle: { iconClass: "ri-riding-fill", aliases: ["cycling", "bikingStationary", "handCycling"] },
    cardio: { iconClass: ICONS.Cardio, aliases: ["mixedCardio", "highIntensityIntervalTraining", "elliptical", "stairClimbing", "stairClimbingMachine", "bootCamp"] },
    yoga: { iconClass: "ri-open-arm-fill", aliases: ["pilates", "stretching", "flexibility"] },
    dance: { iconClass: "ri-music-2-fill", aliases: ["dancing", "cardioDance", "socialDance"] },
    meditation: { iconClass: "ri-leaf-fill", aliases: ["guidedBreathing", "mindAndBody"] },
    rowing: { iconClass: "ri-sailboat-fill", aliases: ["rowingMachine", "paddling", "paddleSports"] },
    skiing: { iconClass: "ri-snowflake-fill", aliases: ["crossCountrySkiing", "downhillSkiing", "snowboarding"] },
    nap: { iconClass: ICONS.Sleep, aliases: ["sleep"] },
    soccer: { iconClass: "ri-football-fill", aliases: [] },
    tennis: { iconClass: "ri-ping-pong-fill", aliases: ["tableTennis", "racquetball", "badminton", "squash", "pickleball"] },
    other: { iconClass: ICONS.Activity, aliases: [] }
};

export function workoutIcon(type: string) {
    const key = Object.keys(WORKOUT_ICONS).find(key => key === type || WORKOUT_ICONS[key].aliases.includes(type)) ?? "other";
    return { key, iconClass: WORKOUT_ICONS[key].iconClass };
}
