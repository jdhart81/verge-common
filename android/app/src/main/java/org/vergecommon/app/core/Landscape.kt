package org.vergecommon.app.core

import kotlinx.serialization.Serializable

/** The valley and the neighbors' colors that the iPhone app and the website use too (content/landscape.json, docs/LOOK.md). */
@Serializable class Landscape(
    val size: List<Float>, val step: Float, val sun: List<Float>, val far: List<Float>, val mid: List<Float>, val near: List<Float>, val front: List<Float>,
    val stream: List<List<Float>>, val trees: List<List<Float>>, val seasons: Map<String, Palette>, val people: List<String>,
) {
    @Serializable class Palette(
        val sky: List<String>, val sun: String, val far: String, val mid: String, val near: String, val front: String,
        val stream: String, val conifer: String, val broad: String, val trunk: String, val ink: String,
    )
    val last = trees.maxOf { it[4] }
    /** LK4: the same neighbor has the same color on every phone and on the website. */
    fun person(name: String) = people[name.codePoints().toArray().fold(0) { sum, letter -> (sum * 31 + letter) % 9973 } % people.size]
    companion object {
        fun read(data: ByteArray) = vergeJson.decodeFromString<Landscape>(data.decodeToString())
        /** The first letters of at most two words. */
        fun letters(name: String) = name.split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).mapNotNull { word -> word.firstOrNull { it.isLetterOrDigit() } }.joinToString("").uppercase()
    }
}
