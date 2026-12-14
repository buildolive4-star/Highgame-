package com.example.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.DirectionsWalk
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.FilterHdr
import androidx.compose.material.icons.filled.Flight
import androidx.compose.material.icons.filled.Forest
import androidx.compose.material.icons.filled.HighQuality
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.Pets
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.Water
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.filled.Whatshot
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.model.EntityCategory
import com.example.model.EntityRuntimeState
import com.example.model.ModelLoadStatus
import com.example.model.WorldCatalog
import com.example.model.WorldEntity
import com.example.model.WorldUiState
import com.example.ui.components.DinoWebView
import com.example.ui.components.VirtualJoystick
import com.example.ui.theme.FernEmerald
import com.example.ui.theme.LavaEmber
import com.example.ui.theme.MoltenAmber
import com.example.ui.theme.ObsidianDeep
import com.example.ui.theme.ObsidianGlass
import com.example.ui.theme.ParchmentCream
import com.example.ui.theme.PhoenixCrimson
import com.example.ui.theme.StoneMuted
import com.example.viewmodel.WorldViewModel

@Composable
fun WorldScreen(
    viewModel: WorldViewModel
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val focusedEntity = WorldCatalog.byId(uiState.focusedEntityId)
    val focusedRuntime = uiState.entityStates[uiState.focusedEntityId]

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianDeep)
    ) {
        // Full-bleed high-FPS 3D Prehistoric World
        DinoWebView(
            viewModel = viewModel,
            modifier = Modifier
                .fillMaxSize()
                .testTag("world_webview")
        )

        // Slim Floating Top Bar (leaves 90%+ viewport unobstructed)
        AnimatedVisibility(
            visible = uiState.isHudVisible,
            enter = fadeIn() + slideInVertically { -it / 2 },
            exit = fadeOut() + slideOutVertically { -it / 2 },
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 10.dp, vertical = 8.dp)
        ) {
            CompactTopBar(
                uiState = uiState,
                onCycleAtmosphere = viewModel::cycleAtmosphere,
                onToggleAudio = viewModel::toggleAudio,
                onToggleAutoTour = viewModel::toggleAutoTour,
                onToggleHdMode = viewModel::toggleHdMode,
                onToggleHud = viewModel::toggleHudVisibility,
                onRetryFailed = viewModel::retryFailedModels
            )
        }

        // Minimal Cinema Mode Restore Button
        AnimatedVisibility(
            visible = !uiState.isHudVisible,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(12.dp)
        ) {
            Surface(
                onClick = viewModel::toggleHudVisibility,
                shape = CircleShape,
                color = ObsidianGlass,
                border = BorderStroke(1.dp, MoltenAmber.copy(alpha = 0.5f)),
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("restore_hud_button")
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Visibility,
                        contentDescription = stringResource(R.string.cd_toggle_hud),
                        tint = MoltenAmber,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.hud_show_ui),
                        style = MaterialTheme.typography.labelMedium,
                        color = ParchmentCream
                    )
                }
            }
        }

        // Compact Floating Bottom Dock
        AnimatedVisibility(
            visible = uiState.isHudVisible,
            enter = fadeIn() + slideInVertically { it / 2 },
            exit = fadeOut() + slideOutVertically { it / 2 },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(bottom = 8.dp)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 760.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Virtual Hand-Movement Joystick (Valley Free-Roam + Walkable Creatures) & Roar Action
                val showJoystick = uiState.focusedEntityId == "overview" || focusedEntity.walkable
                val showRoar = uiState.focusedEntityId == "overview" || focusedEntity.walkable || focusedEntity.category == EntityCategory.FLYER
                if (showJoystick || showRoar) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Bottom
                    ) {
                        if (showJoystick) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                VirtualJoystick(
                                    accentColor = focusedEntity.accent,
                                    size = 98.dp,
                                    onMove = viewModel::sendJoystick
                                )
                                Text(
                                    text = if (uiState.focusedEntityId == "overview") "Move Valley" else "Walk ${focusedEntity.title}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = ParchmentCream.copy(alpha = 0.85f),
                                    modifier = Modifier.padding(top = 3.dp)
                                )
                            }
                        } else {
                            Spacer(Modifier.width(1.dp))
                        }

                        if (showRoar) {
                            Surface(
                                onClick = viewModel::triggerRoar,
                                shape = CircleShape,
                                color = LavaEmber,
                                shadowElevation = 4.dp,
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .testTag("roar_action_button")
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Whatshot,
                                        contentDescription = stringResource(R.string.hud_roar_action),
                                        tint = ParchmentCream,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(5.dp))
                                    Text(
                                        text = stringResource(R.string.hud_roar_action),
                                        style = MaterialTheme.typography.labelLarge,
                                        color = ParchmentCream
                                    )
                                }
                            }
                        }
                    }
                }

                // Slim Animation Deck when focused on a creature/landmark
                AnimatedVisibility(visible = uiState.focusedEntityId != "overview") {
                    CompactAnimationDeck(
                        entity = focusedEntity,
                        runtimeState = focusedRuntime,
                        isPaused = uiState.isPaused,
                        playbackSpeed = uiState.playbackSpeed,
                        onSelectAnimation = { clip -> viewModel.selectAnimation(focusedEntity.id, clip) },
                        onToggleRoam = { viewModel.toggleRoaming(focusedEntity.id) },
                        onTogglePause = viewModel::togglePause,
                        onCycleSpeed = viewModel::cycleSpeed
                    )
                }

                // Sleek Single-Row Entity Focus Pills
                CompactEntityStrip(
                    entities = WorldCatalog.entities,
                    focusedId = uiState.focusedEntityId,
                    entityStates = uiState.entityStates,
                    onSelect = viewModel::focusEntity
                )
            }
        }
    }
}

@Composable
private fun CompactTopBar(
    uiState: WorldUiState,
    onCycleAtmosphere: () -> Unit,
    onToggleAudio: () -> Unit,
    onToggleAutoTour: () -> Unit,
    onToggleHdMode: () -> Unit,
    onToggleHud: () -> Unit,
    onRetryFailed: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        // Slim Brand + Loading Counter Pill
        Surface(
            shape = CircleShape,
            color = ObsidianGlass,
            border = BorderStroke(1.dp, MoltenAmber.copy(alpha = 0.35f))
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
            ) {
                if (uiState.loadedCount < uiState.totalModels && !uiState.hasFailedModels) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(12.dp),
                        strokeWidth = 1.8.dp,
                        color = MoltenAmber
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(if (uiState.hasFailedModels) PhoenixCrimson else FernEmerald)
                    )
                }
                Spacer(Modifier.width(7.dp))
                Text(
                    text = stringResource(R.string.app_name),
                    style = MaterialTheme.typography.titleSmall,
                    color = ParchmentCream
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = "${uiState.loadedCount}/${uiState.totalModels}",
                    style = MaterialTheme.typography.labelSmall,
                    color = StoneMuted
                )
                if (uiState.hasFailedModels) {
                    Spacer(Modifier.width(4.dp))
                    IconButton(
                        onClick = onRetryFailed,
                        modifier = Modifier
                            .size(28.dp)
                            .testTag("retry_models_button")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.hud_retry_models),
                            tint = MoltenAmber,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }
        }

        // Compact Icon Action Cluster
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            MiniHudButton(
                icon = Icons.Default.WbSunny,
                contentDescription = stringResource(R.string.cd_toggle_time),
                active = false,
                testTag = "atmosphere_cycle_button",
                onClick = onCycleAtmosphere
            )
            MiniHudButton(
                icon = if (uiState.isHdMode) Icons.Default.HighQuality else Icons.Default.Bolt,
                contentDescription = if (uiState.isHdMode) "Switch to fast mode" else "Switch to HD mode",
                active = uiState.isHdMode,
                testTag = "quality_toggle_button",
                onClick = onToggleHdMode
            )
            MiniHudButton(
                icon = if (uiState.isAudioEnabled) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                contentDescription = stringResource(R.string.cd_toggle_audio),
                active = uiState.isAudioEnabled,
                testTag = "audio_toggle_button",
                onClick = onToggleAudio
            )
            MiniHudButton(
                icon = Icons.Default.Explore,
                contentDescription = stringResource(R.string.cd_toggle_tour),
                active = uiState.isAutoTour,
                testTag = "tour_toggle_button",
                onClick = onToggleAutoTour
            )
            MiniHudButton(
                icon = Icons.Default.VisibilityOff,
                contentDescription = stringResource(R.string.cd_toggle_hud),
                active = false,
                testTag = "hide_hud_button",
                onClick = onToggleHud
            )
        }
    }
}

@Composable
private fun MiniHudButton(
    icon: ImageVector,
    contentDescription: String,
    active: Boolean,
    testTag: String,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = if (active) MoltenAmber else ObsidianGlass,
        border = BorderStroke(
            width = 1.dp,
            color = if (active) MoltenAmber else Color.White.copy(alpha = 0.16f)
        ),
        modifier = Modifier
            .size(40.dp)
            .minimumInteractiveComponentSize()
            .testTag(testTag)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = if (active) ObsidianDeep else ParchmentCream,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
private fun CompactAnimationDeck(
    entity: WorldEntity,
    runtimeState: EntityRuntimeState?,
    isPaused: Boolean,
    playbackSpeed: Float,
    onSelectAnimation: (String) -> Unit,
    onToggleRoam: () -> Unit,
    onTogglePause: () -> Unit,
    onCycleSpeed: () -> Unit
) {
    val clips = runtimeState?.animations.orEmpty()
    val activeClip = runtimeState?.activeAnimation.orEmpty()
    val isRoaming = runtimeState?.isRoaming ?: true

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = ObsidianGlass,
        border = BorderStroke(1.dp, entity.accent.copy(alpha = 0.35f)),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp)
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = entity.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = ParchmentCream,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (entity.supportsRoamToggle) {
                        SmallChip(
                            label = stringResource(if (isRoaming) R.string.hud_roam_mode else R.string.hud_inspect_mode),
                            icon = Icons.Default.DirectionsWalk,
                            highlighted = isRoaming,
                            accent = entity.accent,
                            testTag = "roam_toggle_button",
                            onClick = onToggleRoam
                        )
                    }
                    SmallChip(
                        label = "${playbackSpeed}×",
                        icon = Icons.Default.Speed,
                        highlighted = false,
                        accent = entity.accent,
                        testTag = "speed_cycle_button",
                        onClick = onCycleSpeed
                    )
                    Surface(
                        onClick = onTogglePause,
                        shape = CircleShape,
                        color = entity.accent.copy(alpha = 0.22f),
                        border = BorderStroke(1.dp, entity.accent.copy(alpha = 0.55f)),
                        modifier = Modifier
                            .size(34.dp)
                            .testTag("play_pause_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = if (isPaused) Icons.Default.PlayArrow else Icons.Default.Pause,
                                contentDescription = stringResource(R.string.cd_play_pause),
                                tint = ParchmentCream,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
            }

            if (clips.isNotEmpty()) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    contentPadding = PaddingValues(end = 4.dp)
                ) {
                    items(clips) { clipName ->
                        val selected = clipName == activeClip
                        Surface(
                            onClick = { onSelectAnimation(clipName) },
                            shape = CircleShape,
                            color = if (selected) entity.accent else Color.White.copy(alpha = 0.09f),
                            modifier = Modifier.testTag("anim_chip_${clipName.lowercase().replace(" ", "_")}")
                        ) {
                            Text(
                                text = clipName.replace('_', ' ').replace('|', ' ').trim().take(20),
                                style = MaterialTheme.typography.labelMedium,
                                color = if (selected) ObsidianDeep else ParchmentCream,
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                                maxLines = 1
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SmallChip(
    label: String,
    icon: ImageVector,
    highlighted: Boolean,
    accent: Color,
    testTag: String,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = if (highlighted) accent.copy(alpha = 0.25f) else Color.White.copy(alpha = 0.08f),
        border = BorderStroke(1.dp, if (highlighted) accent else Color.White.copy(alpha = 0.14f)),
        modifier = Modifier.testTag(testTag)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (highlighted) accent else ParchmentCream,
                modifier = Modifier.size(13.dp)
            )
            Spacer(Modifier.width(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = ParchmentCream
            )
        }
    }
}

@Composable
private fun CompactEntityStrip(
    entities: List<WorldEntity>,
    focusedId: String,
    entityStates: Map<String, EntityRuntimeState>,
    onSelect: (String) -> Unit
) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        items(entities, key = { it.id }) { entity ->
            val selected = entity.id == focusedId
            val runtime = entityStates[entity.id]
            val isLoaded = entity.id == "overview" || runtime?.status == ModelLoadStatus.LOADED
            val isError = runtime?.status == ModelLoadStatus.ERROR

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (selected) entity.accent else ObsidianGlass)
                    .border(
                        width = 1.dp,
                        color = if (selected) entity.accent else Color.White.copy(alpha = 0.18f),
                        shape = CircleShape
                    )
                    .clickable { onSelect(entity.id) }
                    .minimumInteractiveComponentSize()
                    .testTag("entity_card_${entity.id}")
                    .padding(horizontal = 12.dp, vertical = 9.dp)
            ) {
                Icon(
                    imageVector = iconForEntity(entity.id),
                    contentDescription = entity.title,
                    tint = if (selected) ObsidianDeep else entity.accent,
                    modifier = Modifier.size(16.dp)
                )
                Text(
                    text = entity.title,
                    style = MaterialTheme.typography.labelLarge,
                    color = if (selected) ObsidianDeep else ParchmentCream,
                    maxLines = 1
                )
                if (entity.id != "overview" && !selected) {
                    Box(
                        modifier = Modifier
                            .size(6.dp)
                            .clip(CircleShape)
                            .background(
                                when {
                                    isLoaded -> FernEmerald
                                    isError -> PhoenixCrimson
                                    else -> MoltenAmber
                                }
                            )
                    )
                }
            }
        }
    }
}

private fun iconForEntity(id: String): ImageVector = when (id) {
    "overview" -> Icons.Default.Public
    "trex" -> Icons.Default.Pets
    "dragon" -> Icons.Default.LocalFireDepartment
    "troll" -> Icons.Default.Whatshot
    "orc" -> Icons.Default.DirectionsWalk
    "phoenix" -> Icons.Default.Flight
    "volcano" -> Icons.Default.FilterHdr
    "waterfall_leveled", "waterfall_animated" -> Icons.Default.Water
    "flora", "ancient_tree", "pink_tree", "jungle_tree", "yard_grass" -> Icons.Default.Forest
    "rock_pile" -> Icons.Default.FilterHdr
    else -> Icons.Default.AutoAwesome
}
