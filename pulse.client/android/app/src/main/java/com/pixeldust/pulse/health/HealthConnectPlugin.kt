package com.pixeldust.pulse.health

import android.content.Intent
import android.health.connect.HealthConnectException
import android.os.Build
import android.os.RemoteException
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures

import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId

import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import com.getcapacitor.JSArray
import androidx.health.connect.client.records.Record
import java.time.temporal.ChronoUnit
import kotlin.reflect.KClass

@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {

    private lateinit var permissionLauncher: ActivityResultLauncher<Set<String>>
    private var pendingPermissionCall: PluginCall? = null

    companion object {
        private val NUTRITION_METRICS = setOf<AggregateMetric<*>>(
            NutritionRecord.ENERGY_TOTAL, NutritionRecord.PROTEIN_TOTAL,
            NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL, NutritionRecord.TOTAL_FAT_TOTAL
        )

        private val DAILY_PERMISSIONS = mapOf(
            "steps" to HealthPermission.getReadPermission(StepsRecord::class),
            "nutrition" to HealthPermission.getReadPermission(NutritionRecord::class),
            "sleep" to HealthPermission.getReadPermission(SleepSessionRecord::class),
            "resting heart rate" to HealthPermission.getReadPermission(RestingHeartRateRecord::class),
            "exercise" to HealthPermission.getReadPermission(ExerciseSessionRecord::class)
        )

        private val PERMISSIONS = DAILY_PERMISSIONS.values.toSet() + setOf(
            HealthPermission.getReadPermission(WeightRecord::class),
            HealthPermission.getReadPermission(HeightRecord::class),
            HealthPermission.getReadPermission(DistanceRecord::class),
            HealthPermission.getReadPermission(BodyFatRecord::class)
        )
    }

    override fun load() {
        permissionLauncher =
            activity.registerForActivityResult(
                PermissionController.createRequestPermissionResultContract()
            ) { granted ->

                val call = pendingPermissionCall ?: return@registerForActivityResult

                val ret = JSObject()
                ret.put("granted", if (call.getBoolean("history") == true)
                    HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY in granted else granted.containsAll(PERMISSIONS))

                call.resolve(ret)
                pendingPermissionCall = null
            }
    }

    @PluginMethod
    fun requestHealthConnectPermissions(call: PluginCall) {
        if (pendingPermissionCall != null) {
            call.reject("Another permission request is open")
            return
        }
        var requested = PERMISSIONS
        if (call.getBoolean("history") == true) {
            val features = HealthConnectClient.getOrCreate(context).features
            if (features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY)
                != HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) {
                call.resolve(JSObject().apply { put("granted", false) })
                return
            }
            requested = setOf(HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY)
        }
        pendingPermissionCall = call
        activity.runOnUiThread { permissionLauncher.launch(requested) }
    }

    @PluginMethod
    fun openHealthConnectSettings(call: PluginCall) {
        try {
            val intent = Intent(
                HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS
            )

            activity.startActivity(intent)

            call.resolve()
        } catch (e: Exception) {
            call.reject(e.message, e)
        }
    }


    @PluginMethod
    fun isAvailable(call: PluginCall) {

        val provider = "com.google.android.apps.healthdata"

        val status = HealthConnectClient.getSdkStatus(
            context,
            provider
        )

        val ret = JSObject()

        when (status) {
            HealthConnectClient.SDK_AVAILABLE -> {
                ret.put("available", true)
                ret.put("status", status)
                ret.put("reason", "available")
            }

            HealthConnectClient.SDK_UNAVAILABLE -> {
                ret.put("available", false)
                ret.put("status", status)
                ret.put("reason", "unsupported")
            }

            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                ret.put("available", false)
                ret.put("status", status)
                ret.put("reason", "update_required")
            }
        }

        call.resolve(ret)
    }

    private suspend fun <T : Record> readRecords(
        recordType: KClass<T>,
        start: Instant,
        end: Instant
    ) = readRecords(recordType, TimeRangeFilter.between(start, end))

    private suspend fun <T : Record> readRecords(
        recordType: KClass<T>,
        range: TimeRangeFilter
    ): List<T> {
        val client = HealthConnectClient.getOrCreate(context)

        val records = mutableListOf<T>()
        val seenTokens = mutableSetOf<String>()
        var token: String? = null
        while (true) {
            val page = client.readRecords(ReadRecordsRequest(
                recordType, range, pageToken = token
            ))
            records.addAll(page.records)
            // The standalone Health Connect app can return an empty final page token.
            val next = page.pageToken
            if (next.isNullOrBlank()) return records
            check(seenTokens.add(next)) { "Health Connect repeated a page token" }
            token = next
        }
    }

//    private suspend fun aggregate(
//        metrics: Set<AggregateMetric<*>>,
//        start: Instant,
//        end: Instant
//    ): Map<AggregateMetric<*>, Any?> {
//        val client = HealthConnectClient.getOrCreate(context)
//
//        return client.aggregate(
//            AggregateRequest(
//                metrics = metrics,
//                timeRangeFilter = TimeRangeFilter.between(start, end)
//            )
//        )
//    }

    private fun readFailureCode(error: Exception): String {
        // AndroidX can wrap the platform error in a different exception.
        var root: Throwable = error
        for (cause in generateSequence<Throwable>(error) { it.cause }) {
            root = cause
            if (Build.VERSION.SDK_INT >= 34 && cause is HealthConnectException) {
                return when (cause.errorCode) {
                    HealthConnectException.ERROR_SECURITY -> "ACCESS_DENIED"
                    HealthConnectException.ERROR_RATE_LIMIT_EXCEEDED -> "RATE_LIMITED"
                    HealthConnectException.ERROR_DATA_SYNC_IN_PROGRESS -> "SYNC_IN_PROGRESS"
                    HealthConnectException.ERROR_INTERNAL -> "HC_INTERNAL"
                    HealthConnectException.ERROR_INVALID_ARGUMENT -> "HC_INVALID_ARGUMENT"
                    HealthConnectException.ERROR_IO -> "HC_IO"
                    HealthConnectException.ERROR_REMOTE -> "HC_REMOTE"
                    HealthConnectException.ERROR_UNSUPPORTED_OPERATION -> "HC_UNSUPPORTED"
                    else -> "HC_${cause.errorCode}"
                }
            }
            if (cause is SecurityException) return "ACCESS_DENIED"
            // The standalone Health Connect app also uses RemoteException for service errors.
            if (cause is RemoteException) {
                val message = cause.message.orEmpty()
                val reason = message.lowercase().replace('_', ' ')
                if (reason.contains("rate limit") || reason.contains("too many requests") ||
                    (reason.contains("quota") && (reason.contains("exceed") ||
                        reason.contains("exhaust") || reason.contains("insufficient")))) return "RATE_LIMITED"
                when (message) {
                    "Binding to service failed", "Null binding" -> return "BIND_FAILED"
                    "Binder died", "Binding died" -> return "DISCONNECTED"
                }
            }
        }
        // Exception messages can contain record contents. Only return the class name.
        return root.javaClass.simpleName.ifBlank { "READ_FAILED" }
    }

    private fun launchPluginCall(
        call: PluginCall,
        block: suspend () -> JSObject
    ) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val result = block()

                withContext(Dispatchers.Main) {
                    call.resolve(result)
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject("Health Connect read failed", readFailureCode(e))
                }
            }
        }
    }

    private fun PluginCall.getTimeRange(): Pair<Instant, Instant> =
        Pair(
            Instant.parse(getString("startUtc")!!),
            Instant.parse(getString("endUtc")!!)
        )

    @PluginMethod
    fun hasHealthConnectPermissions(call: PluginCall) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val client = HealthConnectClient.getOrCreate(context)

                val granted = client.permissionController
                    .getGrantedPermissions()

                val ret = JSObject()
                ret.put("has_permissions", granted.containsAll(PERMISSIONS))
                ret.put("missingDaily", JSArray(DAILY_PERMISSIONS.filterValues { it !in granted }.keys.toList()))
                ret.put("androidApi", Build.VERSION.SDK_INT)

                withContext(Dispatchers.Main) {
                    call.resolve(ret)
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject("Health Connect permission check failed", readFailureCode(e))
                }
            }
        }
    }

    private fun ExerciseSessionRecord.localStartDate(): LocalDate =
        startTime.atZone(startZoneOffset ?: ZoneId.systemDefault()).toLocalDate()

    private fun ExerciseSessionRecord.isAutomatic(): Boolean =
        metadata.recordingMethod == Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED

    private fun ExerciseSessionRecord.includeWorkout(hevyOnly: Boolean): Boolean =
        !isAutomatic() && (!hevyOnly || metadata.dataOrigin.packageName == "com.hevy")

    private suspend fun readWorkoutCandidates(first: LocalDate, until: LocalDate): List<ExerciseSessionRecord> {
        return readRecords(
            ExerciseSessionRecord::class,
            TimeRangeFilter.between(first.atStartOfDay(), until.atStartOfDay())
        )
    }

    @PluginMethod
    fun readReport(call: PluginCall) = launchPluginCall(call) {
        val months = call.getInt("months") ?: 1
        require(months == 1 || months == 3 || months == 12)
        val backfill = call.getBoolean("backfill") == true
        val details = if (backfill && call.getBoolean("diagnostics") == true) JSObject() else null
        val days = coroutineScope {
            loadReport(LocalDate.parse(call.getString("date")!!), months, backfill, details, call.getBoolean("hevyOnly") == true)
        }
        if (!backfill) days else JSObject().apply {
            put("days", days)
            if (details != null) put("details", details)
        }
    }

    private suspend fun CoroutineScope.loadReport(
        first: LocalDate, months: Int, backfill: Boolean, details: JSObject?, hevyOnly: Boolean
    ): JSObject {
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        fun canRead(type: KClass<out Record>) = HealthPermission.getReadPermission(type) in granted
        val until = minOf(first.plusMonths(months.toLong()), LocalDate.now().plusDays(1))
        val zone = ZoneId.systemDefault()
        val start = first.atStartOfDay(zone).toInstant()
        val end = until.atStartOfDay(zone).toInstant()
        val days = mutableMapOf<LocalDate, JSObject>()
        fun day(time: Instant) = days.getOrPut(time.atZone(zone).toLocalDate()) { JSObject() }

        // Trends need readings throughout the period. A single month only needs the latest.
        suspend fun <T : Record> measurements(type: KClass<T>): List<T> {
            if (!canRead(type)) return emptyList()
            if (backfill) return readRecords(type, start, end)
            if (months > 1) {
                val records = readRecords(type, start, end)
                if (records.isNotEmpty()) return records
            }
            return client.readRecords(ReadRecordsRequest(
                type, TimeRangeFilter.before(minOf(end, Instant.now())), ascendingOrder = false, pageSize = 1
            )).records
        }

        val height = async { measurements(HeightRecord::class) }
        val weight = async { measurements(WeightRecord::class) }
        val bodyFat = async { measurements(BodyFatRecord::class) }
        val workouts = async {
            if (canRead(ExerciseSessionRecord::class)) readWorkoutCandidates(first, until) else null
        }
        val sleep = async {
            if (canRead(SleepSessionRecord::class)) readRecords(SleepSessionRecord::class, start.minus(1, ChronoUnit.DAYS), end)
            else emptyList()
        }

        val metrics = mutableSetOf<AggregateMetric<*>>()
        if (canRead(StepsRecord::class)) metrics.add(StepsRecord.COUNT_TOTAL)
        if (canRead(RestingHeartRateRecord::class)) metrics.add(RestingHeartRateRecord.BPM_AVG)
        if (canRead(DistanceRecord::class)) metrics.add(DistanceRecord.DISTANCE_TOTAL)
        if (canRead(NutritionRecord::class)) metrics.addAll(NUTRITION_METRICS)
        if (metrics.isNotEmpty()) {
            for (bucket in client.dailyTotals(metrics, first, until)) {
                val result = bucket.result
                days[bucket.startTime.toLocalDate()] = JSObject().apply {
                    result[StepsRecord.COUNT_TOTAL]?.let { put("steps", it) }
                    result[RestingHeartRateRecord.BPM_AVG]?.let { put("restingHeartRate", it) }
                    result[DistanceRecord.DISTANCE_TOTAL]?.let { put("distance", it.inKilometers) }
                    result[NutritionRecord.ENERGY_TOTAL]?.let { put("calories", it.inKilocalories) }
                    result[NutritionRecord.PROTEIN_TOTAL]?.let { put("protein", it.inGrams) }
                    result[NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL]?.let { put("carbs", it.inGrams) }
                    result[NutritionRecord.TOTAL_FAT_TOTAL]?.let { put("fat", it.inGrams) }
                }
            }
        }

        height.await().forEach { day(it.time).put("height", it.height.inMeters * 100) }
        weight.await().forEach { day(it.time).put("weight", it.weight.inKilograms) }
        bodyFat.await().forEach { day(it.time).put("bodyFat", it.percentage.value) }
        workouts.await()?.let { sessions ->
            // Explicit zeroes supersede stale counts after a move. Without history access
            // only clear complete days guaranteed to be inside the default read window.
            // Keep days with only automatic sessions so a refresh clears their previous counts.
            val byDate = sessions.groupBy { it.localStartDate() }
                .filterKeys { it >= first && it < until }
            val counts = byDate.mapValues { (_, records) -> records.count { it.includeWorkout(hevyOnly) } }
            if (details != null) {
                val sources = JSObject()
                byDate.values.flatten().groupBy { it.metadata.dataOrigin.packageName }.forEach { (source, records) ->
                    sources.put(source, JSObject().apply {
                        put("counted", records.count { it.includeWorkout(hevyOnly) })
                        put("automatic", records.count { it.isAutomatic() })
                        put("unknown", records.count { it.metadata.recordingMethod == Metadata.RECORDING_METHOD_UNKNOWN })
                    })
                }
                details.put("sources", sources)
            }
            val readableFrom = if (HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY in granted)
                first else minOf(LocalDate.now().minusDays(29), counts.keys.minOrNull() ?: until)
            var date = first
            while (date < until) {
                if (date >= readableFrom || date in counts) {
                    days.getOrPut(date) { JSObject() }.put("workouts", counts[date] ?: 0)
                }
                date = date.plusDays(1)
            }
        }
        for (session in sleep.await()) {
            if (session.endTime < start || session.endTime >= end) continue
            val row = day(session.endTime)
            val seconds = ChronoUnit.SECONDS.between(session.startTime, session.endTime)
            row.put("sleep", row.optDouble("sleep", 0.0) + seconds / 3600.0)
        }
        // One raw record can reveal an earlier start than the grouped nutrition totals.
        if (details != null && canRead(NutritionRecord::class)) {
            try {
                val earliest = client.readRecords(ReadRecordsRequest(
                    NutritionRecord::class, TimeRangeFilter.between(first.atStartOfDay(), until.atStartOfDay()),
                    ascendingOrder = true, pageSize = 1
                )).records.firstOrNull()
                details.put("nutrition", JSObject().apply {
                    if (earliest != null) {
                        val date = earliest.startTime.atZone(earliest.startZoneOffset ?: zone).toLocalDate()
                        put("date", date.toString())
                        put("source", earliest.metadata.dataOrigin.packageName)
                        put("hasCalories", earliest.energy != null)
                    }
                })
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                details.put("nutritionError", readFailureCode(error))
            }
        }
        return JSObject().apply { days.forEach { (date, row) -> put(date.toString(), row) } }
    }

    @PluginMethod
    fun readSteps(call: PluginCall) = launchPluginCall(call) {

        val (start, end) = call.getTimeRange()

        val records = readRecords(
            StepsRecord::class,
            start,
            end
        )

        JSObject().apply {
            put("totalSteps", records.sumOf { it.count })
        }
    }

    @PluginMethod
    fun readSleep(call: PluginCall) = launchPluginCall(call) {

        val (start, end) = call.getTimeRange()

        // Include sessions that started before `start` but ended during
        // the requested range.
        val queryStart = start.minus(1, ChronoUnit.DAYS)

        val records = readRecords(
            SleepSessionRecord::class,
            queryStart,
            end
        )

        val sessions = JSArray()

        for (record in records) {
            if (record.endTime < start || record.endTime >= end)
                continue

            val session = JSObject()

            session.put("startTime", record.startTime.toString())
            session.put("endTime", record.endTime.toString())
            session.put("title", record.title)
            session.put("notes", record.notes)
            session.put("startZoneOffset", record.startZoneOffset?.toString())
            session.put("endZoneOffset", record.endZoneOffset?.toString())

            sessions.put(session)
        }

        JSObject().apply {
            put("sessions", sessions)
        }
    }

    @PluginMethod
    fun readActivities(call: PluginCall) = launchPluginCall(call) {

        val date = LocalDate.parse(call.getString("date")!!)
        val records = readWorkoutCandidates(date, date.plusDays(1))
        val hevyOnly = call.getBoolean("hevyOnly") == true

        val activities = JSArray()

        for (record in records) {
            if (record.localStartDate() != date || !record.includeWorkout(hevyOnly)) continue
            val activity = JSObject()

            val durationMinutes =
                java.time.Duration.between(
                    record.startTime,
                    record.endTime
                ).toMinutes()

            activity.put(
                "type",
                getActivityType(record.exerciseType)
            )

            activity.put(
                "title",
                record.title ?: ""
            )

            activity.put(
                "duration",
                durationMinutes
            )

            activity.put(
                "notes",
                record.notes ?: ""
            )

            activity.put(
                "source",
                record.metadata.dataOrigin.packageName
            )

            activities.put(activity)
        }

        JSObject().apply {
            put("activities", activities)
        }
    }

    // Use the same local calendar days for My Day and for report buckets.
    private suspend fun HealthConnectClient.dailyTotals(
        metrics: Set<AggregateMetric<*>>, first: LocalDate, until: LocalDate
    ) = aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
        metrics, TimeRangeFilter.between(first.atStartOfDay(), until.atStartOfDay()), Period.ofDays(1)
    ))

    @PluginMethod
    fun readNutrition(call: PluginCall) = launchPluginCall(call) {
        val date = LocalDate.parse(call.getString("date")!!)
        val client = HealthConnectClient.getOrCreate(context)
        val result = client.dailyTotals(
            NUTRITION_METRICS + NutritionRecord.DIETARY_FIBER_TOTAL, date, date.plusDays(1)
        ).firstOrNull()?.result

        JSObject().apply {
            put("totalCalories", result?.get(NutritionRecord.ENERGY_TOTAL)?.inKilocalories ?: 0.0)
            put("totalProtein", result?.get(NutritionRecord.PROTEIN_TOTAL)?.inGrams ?: 0.0)
            put("totalCarbohydrates", result?.get(NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL)?.inGrams ?: 0.0)
            put("totalFats", result?.get(NutritionRecord.TOTAL_FAT_TOTAL)?.inGrams ?: 0.0)
            put("totalFiber", result?.get(NutritionRecord.DIETARY_FIBER_TOTAL)?.inGrams ?: 0.0)
        }
    }

    @PluginMethod
    fun readRestingHeartRate(call: PluginCall) = launchPluginCall(call) {

        val (start, end) = call.getTimeRange()

        val records = readRecords(
            RestingHeartRateRecord::class,
            start,
            end
        )

        val restingHeartRateAverage =
            if (records.isEmpty()) {
                0.0
            } else {
                records.sumOf { it.beatsPerMinute.toDouble() } / records.size
            }

        JSObject().apply {
            put("averageRestingHeartRate", restingHeartRateAverage)
        }
    }

    private fun getActivityType(type: Int): String =
        when (type) {
            ExerciseSessionRecord.EXERCISE_TYPE_BADMINTON -> "badminton"
            ExerciseSessionRecord.EXERCISE_TYPE_BASEBALL -> "baseball"
            ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL -> "basketball"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "cycling"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "bikingStationary"
            ExerciseSessionRecord.EXERCISE_TYPE_BOOT_CAMP -> "bootCamp"
            ExerciseSessionRecord.EXERCISE_TYPE_BOXING -> "boxing"
            ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "calisthenics"
            ExerciseSessionRecord.EXERCISE_TYPE_CRICKET -> "cricket"
            ExerciseSessionRecord.EXERCISE_TYPE_DANCING -> "dancing"
            ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "elliptical"
            ExerciseSessionRecord.EXERCISE_TYPE_EXERCISE_CLASS -> "exerciseClass"
            ExerciseSessionRecord.EXERCISE_TYPE_FENCING -> "fencing"
            ExerciseSessionRecord.EXERCISE_TYPE_FOOTBALL_AMERICAN -> "americanFootball"
            ExerciseSessionRecord.EXERCISE_TYPE_FOOTBALL_AUSTRALIAN -> "australianFootball"
            ExerciseSessionRecord.EXERCISE_TYPE_FRISBEE_DISC -> "frisbeedisc"
            ExerciseSessionRecord.EXERCISE_TYPE_GOLF -> "golf"
            ExerciseSessionRecord.EXERCISE_TYPE_GYMNASTICS -> "gymnastics"
            ExerciseSessionRecord.EXERCISE_TYPE_HANDBALL -> "handball"
            ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING ->
                "highIntensityIntervalTraining"
            ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hiking"
            ExerciseSessionRecord.EXERCISE_TYPE_ICE_HOCKEY -> "iceHockey"
            ExerciseSessionRecord.EXERCISE_TYPE_ICE_SKATING -> "iceSkating"
            ExerciseSessionRecord.EXERCISE_TYPE_MARTIAL_ARTS -> "martialArts"
            ExerciseSessionRecord.EXERCISE_TYPE_PADDLING -> "paddling"
            ExerciseSessionRecord.EXERCISE_TYPE_PARAGLIDING -> "paraGliding"
            ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "pilates"
            ExerciseSessionRecord.EXERCISE_TYPE_RACQUETBALL -> "racquetball"
            ExerciseSessionRecord.EXERCISE_TYPE_ROCK_CLIMBING -> "rockClimbing"
            ExerciseSessionRecord.EXERCISE_TYPE_ROLLER_HOCKEY -> "rollerHockey"
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING -> "rowing"
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "rowingMachine"
            ExerciseSessionRecord.EXERCISE_TYPE_RUGBY -> "rugby"
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "running"
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "runningTreadmill"
            ExerciseSessionRecord.EXERCISE_TYPE_SAILING -> "sailing"
            ExerciseSessionRecord.EXERCISE_TYPE_SCUBA_DIVING -> "scubaDiving"
            ExerciseSessionRecord.EXERCISE_TYPE_SKATING -> "skating"
            ExerciseSessionRecord.EXERCISE_TYPE_SKIING -> "skiing"
            ExerciseSessionRecord.EXERCISE_TYPE_SNOWBOARDING -> "snowboarding"
            ExerciseSessionRecord.EXERCISE_TYPE_SNOWSHOEING -> "snowshoeing"
            ExerciseSessionRecord.EXERCISE_TYPE_SOCCER -> "soccer"
            ExerciseSessionRecord.EXERCISE_TYPE_SOFTBALL -> "softball"
            ExerciseSessionRecord.EXERCISE_TYPE_SQUASH -> "squash"
            ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING -> "stairClimbing"
            ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE ->
                "stairClimbingMachine"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING ->
                "strengthTraining"
            ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING -> "stretching"
            ExerciseSessionRecord.EXERCISE_TYPE_SURFING -> "surfing"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER ->
                "swimmingOpenWater"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "swimmingPool"
            ExerciseSessionRecord.EXERCISE_TYPE_TABLE_TENNIS -> "tableTennis"
            ExerciseSessionRecord.EXERCISE_TYPE_TENNIS -> "tennis"
            ExerciseSessionRecord.EXERCISE_TYPE_VOLLEYBALL -> "volleyball"
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walking"
            ExerciseSessionRecord.EXERCISE_TYPE_WATER_POLO -> "waterPolo"
            ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "weightlifting"
            ExerciseSessionRecord.EXERCISE_TYPE_WHEELCHAIR -> "wheelchair"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
            else -> "other"
        }
}
