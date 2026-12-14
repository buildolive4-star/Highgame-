package com.example.model

import androidx.compose.ui.graphics.Color
import com.example.ui.theme.FernEmerald
import com.example.ui.theme.LagoonCyan
import com.example.ui.theme.LavaEmber
import com.example.ui.theme.MoltenAmber
import com.example.ui.theme.MoltenGold
import com.example.ui.theme.PhoenixCrimson
import com.example.ui.theme.StoneMuted

enum class EntityCategory {
    OVERVIEW,
    CREATURE,
    FLYER,
    LANDMARK,
    FLORA
}

data class WorldEntity(
    val id: String,
    val title: String,
    val subtitle: String,
    val category: EntityCategory,
    val accent: Color,
    val walkable: Boolean = false,
    val supportsRoamToggle: Boolean = false
)

enum class AtmospherePreset(val id: String, val label: String) {
    HAUNTED("haunted", "Dark Jungle"),
    VOLCANIC("volcanic", "Volcanic Hell"),
    SUNSET("sunset", "Blood Sunset"),
    NOON("noon", "Jurassic Noon")
}

enum class ModelLoadStatus {
    LOADING,
    LOADED,
    ERROR
}

data class EntityRuntimeState(
    val status: ModelLoadStatus = ModelLoadStatus.LOADING,
    val animations: List<String> = emptyList(),
    val activeAnimation: String = "",
    val isRoaming: Boolean = true
)

data class WorldUiState(
    val worldReady: Boolean = false,
    val loadedCount: Int = 0,
    val totalModels: Int = 14,
    val focusedEntityId: String = "overview",
    val atmosphere: AtmospherePreset = AtmospherePreset.HAUNTED,
    val isPaused: Boolean = false,
    val playbackSpeed: Float = 1.0f,
    val isAutoTour: Boolean = false,
    val isAudioEnabled: Boolean = true,
    val isHudVisible: Boolean = true,
    val isHdMode: Boolean = false,
    val entityStates: Map<String, EntityRuntimeState> = emptyMap(),
    val errorBanner: String? = null
) {
    val hasFailedModels: Boolean
        get() = entityStates.values.any { it.status == ModelLoadStatus.ERROR }
}

object WorldCatalog {
    val entities: List<WorldEntity> = listOf(
        WorldEntity(
            id = "overview",
            title = "Valley",
            subtitle = "Grand Panorama",
            category = EntityCategory.OVERVIEW,
            accent = MoltenGold
        ),
        WorldEntity(
            id = "trex",
            title = "T-Rex",
            subtitle = "6-Dino Pack",
            category = EntityCategory.CREATURE,
            accent = MoltenAmber,
            walkable = true,
            supportsRoamToggle = true
        ),
        WorldEntity(
            id = "dragon",
            title = "Fire Dragon",
            subtitle = "5-Dragon Flight",
            category = EntityCategory.FLYER,
            accent = LavaEmber,
            supportsRoamToggle = true
        ),
        WorldEntity(
            id = "troll",
            title = "Troll Demon",
            subtitle = "2-Brute Pack",
            category = EntityCategory.CREATURE,
            accent = LavaEmber,
            walkable = true,
            supportsRoamToggle = true
        ),
        WorldEntity(
            id = "orc",
            title = "Orc Demon",
            subtitle = "3-Warrior Patrol",
            category = EntityCategory.CREATURE,
            accent = PhoenixCrimson,
            walkable = true,
            supportsRoamToggle = true
        ),
        WorldEntity(
            id = "phoenix",
            title = "Phoenix",
            subtitle = "3-Phoenix Flock",
            category = EntityCategory.FLYER,
            accent = MoltenGold,
            supportsRoamToggle = true
        ),
        WorldEntity(
            id = "volcano",
            title = "Volcano",
            subtitle = "Erupting Peak",
            category = EntityCategory.LANDMARK,
            accent = LavaEmber
        ),
        WorldEntity(
            id = "waterfall_leveled",
            title = "Twin Falls",
            subtitle = "Leveled Cascade",
            category = EntityCategory.LANDMARK,
            accent = LagoonCyan
        ),
        WorldEntity(
            id = "waterfall_animated",
            title = "Lagoon Fall",
            subtitle = "Animated Rapids",
            category = EntityCategory.LANDMARK,
            accent = LagoonCyan
        ),
        WorldEntity(
            id = "flora",
            title = "Red Ginger",
            subtitle = "Swaying Grove",
            category = EntityCategory.FLORA,
            accent = FernEmerald
        ),
        WorldEntity(
            id = "ancient_tree",
            title = "World Tree",
            subtitle = "Ancient Sacred Tree",
            category = EntityCategory.FLORA,
            accent = FernEmerald
        ),
        WorldEntity(
            id = "pink_tree",
            title = "Pink Blossom",
            subtitle = "Wind-Blown Tree",
            category = EntityCategory.FLORA,
            accent = PhoenixCrimson
        ),
        WorldEntity(
            id = "jungle_tree",
            title = "Jungle Tree",
            subtitle = "Canopy Tree",
            category = EntityCategory.FLORA,
            accent = FernEmerald
        ),
        WorldEntity(
            id = "rock_pile",
            title = "Rock Piles",
            subtitle = "Basalt Boulders",
            category = EntityCategory.LANDMARK,
            accent = StoneMuted
        ),
        WorldEntity(
            id = "yard_grass",
            title = "Jungle Grass",
            subtitle = "Lush Ground Cover",
            category = EntityCategory.FLORA,
            accent = FernEmerald
        )
    )

    fun byId(id: String): WorldEntity = entities.firstOrNull { it.id == id } ?: entities.first()
}
