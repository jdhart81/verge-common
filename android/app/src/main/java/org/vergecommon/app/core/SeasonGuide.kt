package org.vergecommon.app.core

import java.time.Instant
import java.time.ZoneId
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable enum class Season {
    @SerialName("winter") Winter, @SerialName("spring") Spring, @SerialName("summer") Summer, @SerialName("autumn") Autumn;
    val word get() = name.lowercase()
    companion object {
        /** The season by calendar month. South of the equator it is half a year away. The person can choose another. */
        fun now(southern: Boolean, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()) =
            entries[(now.atZone(zone).monthValue % 12 / 3 + if (southern) 2 else 0) % 4]
    }
}
@Serializable data class SeasonActivity(
    val id: String, val title: String, val minutes: Int, val seasons: List<Season>, val why: String,
    val steps: List<String>, val record: String, val method: String, val together: String, val safety: String,
) {
    /** A journal note with only the method filled in. What was found is never suggested. */
    fun note() = FieldDraft.blank().copy(method = method)
    /** For a person outside the co-op. The sender sees and can change it before it goes anywhere. */
    fun invitation(season: Season) = "I’m going to $together this ${season.word}. It takes about $minutes minutes. Want to come along, or do the same on your land? You can also find your land on the map and see how it could join its neighbors, free: https://vergecommon.com/landscape/"
    /** A first post in a co-op where nobody has written yet. */
    fun opening(season: Season) = "Hello neighbors. This ${season.word} I’d like to $together. It takes about $minutes minutes. Does anyone want to come along, or do the same on their own land and compare notes?"
}
/**
 * Real things to do on your own land, kept in the app so they work with no account, no co-op and no signal.
 * The iPhone app reads the same file (content/season-activities.json).
 */
@Serializable class SeasonGuide(val version: Int, val permission: String, val southern: List<String>, val activities: List<SeasonActivity>) {
    fun season(region: String, now: Instant = Instant.now()) = Season.now(region in southern, now)
    fun during(season: Season) = activities.filter { season in it.seasons }
    /** One suggestion that stays for a week, then moves on. */
    fun pick(season: Season, now: Instant = Instant.now()) = during(season).let { it[(now.epochSecond / 604_800 % it.size).toInt()] }
    companion object { fun read(data: ByteArray) = vergeJson.decodeFromString<SeasonGuide>(data.decodeToString()) }
}
