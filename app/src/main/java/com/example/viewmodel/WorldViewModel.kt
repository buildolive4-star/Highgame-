package com.example.viewmodel

import androidx.lifecycle.ViewModel
import com.example.model.AtmospherePreset
import com.example.model.EntityRuntimeState
import com.example.model.ModelLoadStatus
import com.example.model.WorldUiState
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONArray

sealed interface WorldJsCommand {
    data class FocusEntity(val entityId: String) : WorldJsCommand
    data class PlayAnimation(val entityId: String, val clipName: String) : WorldJsCommand
    data class SetRoaming(val entityId: String, val roaming: Boolean) : WorldJsCommand
    data class SetPaused(val paused: Boolean) : WorldJsCommand
    data class SetSpeed(val speed: Float) : WorldJsCommand
    data class SetAtmosphere(val presetId: String) : WorldJsCommand
    data class SetAutoTour(val enabled: Boolean) : WorldJsCommand
    data class SetAudioEnabled(val enabled: Boolean) : WorldJsCommand
    data class SetHdMode(val enabled: Boolean) : WorldJsCommand
    data object TriggerRoar : WorldJsCommand
    data class JoystickMove(val dx: Float, val dy: Float) : WorldJsCommand
    data object RetryFailedModels : WorldJsCommand
}

class WorldViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(WorldUiState())
    val uiState: StateFlow<WorldUiState> = _uiState.asStateFlow()

    private val _jsCommands = MutableSharedFlow<WorldJsCommand>(extraBufferCapacity = 32)
    val jsCommands: SharedFlow<WorldJsCommand> = _jsCommands.asSharedFlow()

    fun onWorldReady() {
        _uiState.update { it.copy(worldReady = true) }
    }

    fun onModelProgress(
        loadedCount: Int,
        totalCount: Int,
        modelId: String,
        status: String,
        animationsJson: String
    ) {
        val parsedClips = parseClips(animationsJson)
        val loadStatus = when (status) {
            "loaded" -> ModelLoadStatus.LOADED
            "error" -> ModelLoadStatus.ERROR
            else -> ModelLoadStatus.LOADING
        }
        _uiState.update { state ->
            val existing = state.entityStates[modelId] ?: EntityRuntimeState()
            val updated = existing.copy(
                status = loadStatus,
                animations = if (parsedClips.isNotEmpty()) parsedClips else existing.animations,
                activeAnimation = existing.activeAnimation.ifEmpty { parsedClips.firstOrNull().orEmpty() }
            )
            state.copy(
                loadedCount = loadedCount,
                totalModels = totalCount,
                entityStates = state.entityStates + (modelId to updated)
            )
        }
    }

    fun onFocusChangedFromWeb(entityId: String, activeClip: String, isRoaming: Boolean) {
        _uiState.update { state ->
            val existing = state.entityStates[entityId] ?: EntityRuntimeState()
            val updatedMap = if (entityId == "overview") {
                state.entityStates
            } else {
                state.entityStates + (
                    entityId to existing.copy(
                        activeAnimation = activeClip.ifEmpty { existing.activeAnimation },
                        isRoaming = isRoaming
                    )
                )
            }
            state.copy(
                focusedEntityId = entityId,
                entityStates = updatedMap
            )
        }
    }

    fun onWebError(message: String) {
        _uiState.update { it.copy(errorBanner = message) }
    }

    fun focusEntity(entityId: String) {
        _uiState.update { it.copy(focusedEntityId = entityId, isAutoTour = false) }
        _jsCommands.tryEmit(WorldJsCommand.FocusEntity(entityId))
    }

    fun selectAnimation(entityId: String, clipName: String) {
        _uiState.update { state ->
            val current = state.entityStates[entityId] ?: EntityRuntimeState()
            state.copy(
                isPaused = false,
                entityStates = state.entityStates + (entityId to current.copy(activeAnimation = clipName))
            )
        }
        _jsCommands.tryEmit(WorldJsCommand.SetPaused(false))
        _jsCommands.tryEmit(WorldJsCommand.PlayAnimation(entityId, clipName))
    }

    fun toggleRoaming(entityId: String) {
        val current = _uiState.value.entityStates[entityId]?.isRoaming ?: true
        val next = !current
        _uiState.update { state ->
            val prev = state.entityStates[entityId] ?: EntityRuntimeState()
            state.copy(
                entityStates = state.entityStates + (entityId to prev.copy(isRoaming = next))
            )
        }
        _jsCommands.tryEmit(WorldJsCommand.SetRoaming(entityId, next))
    }

    fun togglePause() {
        val next = !_uiState.value.isPaused
        _uiState.update { it.copy(isPaused = next) }
        _jsCommands.tryEmit(WorldJsCommand.SetPaused(next))
    }

    fun cycleSpeed() {
        val speeds = listOf(0.5f, 1.0f, 1.5f, 2.0f)
        val current = _uiState.value.playbackSpeed
        val idx = speeds.indexOfFirst { it == current }.let { if (it < 0) 1 else it }
        val next = speeds[(idx + 1) % speeds.size]
        _uiState.update { it.copy(playbackSpeed = next) }
        _jsCommands.tryEmit(WorldJsCommand.SetSpeed(next))
    }

    fun cycleAtmosphere() {
        val presets = AtmospherePreset.entries
        val next = presets[(_uiState.value.atmosphere.ordinal + 1) % presets.size]
        _uiState.update { it.copy(atmosphere = next) }
        _jsCommands.tryEmit(WorldJsCommand.SetAtmosphere(next.id))
    }

    fun toggleAutoTour() {
        val next = !_uiState.value.isAutoTour
        _uiState.update {
            it.copy(
                isAutoTour = next,
                focusedEntityId = if (next) "overview" else it.focusedEntityId
            )
        }
        _jsCommands.tryEmit(WorldJsCommand.SetAutoTour(next))
    }

    fun toggleAudio() {
        val next = !_uiState.value.isAudioEnabled
        _uiState.update { it.copy(isAudioEnabled = next) }
        _jsCommands.tryEmit(WorldJsCommand.SetAudioEnabled(next))
    }

    fun toggleHudVisibility() {
        _uiState.update { it.copy(isHudVisible = !it.isHudVisible) }
    }

    fun toggleHdMode() {
        val next = !_uiState.value.isHdMode
        _uiState.update { it.copy(isHdMode = next) }
        _jsCommands.tryEmit(WorldJsCommand.SetHdMode(next))
    }

    fun triggerRoar() {
        _jsCommands.tryEmit(WorldJsCommand.TriggerRoar)
    }

    fun sendJoystick(dx: Float, dy: Float) {
        val focused = _uiState.value.focusedEntityId
        if (dx != 0f || dy != 0f) {
            val current = _uiState.value.entityStates[focused]
            if (current != null && current.isRoaming) {
                _uiState.update { state ->
                    state.copy(
                        entityStates = state.entityStates + (focused to current.copy(isRoaming = false))
                    )
                }
                _jsCommands.tryEmit(WorldJsCommand.SetRoaming(focused, false))
            }
        }
        _jsCommands.tryEmit(WorldJsCommand.JoystickMove(dx, dy))
    }

    fun retryFailedModels() {
        _jsCommands.tryEmit(WorldJsCommand.RetryFailedModels)
    }

    private fun parseClips(json: String): List<String> {
        if (json.isBlank()) return emptyList()
        return runCatching {
            val arr = JSONArray(json)
            List(arr.length()) { i -> arr.optString(i) }.filter { it.isNotBlank() }
        }.getOrDefault(emptyList())
    }
}
