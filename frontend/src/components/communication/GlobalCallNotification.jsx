import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Phone,
  Video,
  PhoneOff,
  Check,
  Mic,
  MicOff,
  VideoOff,
  MonitorUp,
  MonitorOff,
  Minimize2,
  Maximize2,
  Minus,
  X,
  Monitor,
  AppWindow,
  Loader2,
  RefreshCw,
  Settings,
  Volume2,
} from 'lucide-react';
import { useCommunication } from '../../context/CommunicationContext.jsx';
import UserAvatar from '../common/UserAvatar.jsx';

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function GlobalCallNotification() {
  const comm = useCommunication();
  const [selectedSourceId, setSelectedSourceId] = useState(null);

  if (!comm) return null;

  const {
    incomingCall,
    activeCall,
    heldCall,
    remoteOnHold,
    switchCalls,
    dismissNoAnswer,
    rcIncomingRequest,
    rcPendingRequest,
    rcActiveOwner,
    rcActiveViewer,
    requestRemoteControl,
    allowRemoteControl,
    denyRemoteControl,
    revokeRemoteControl,
    releaseRemoteControl,
    audioInputDevices,
    audioOutputDevices,
    selectedMicId,
    selectedSpeakerId,
    audioSettingsOpen,
    setAudioSettingsOpen,
    refreshAudioDevices,
    selectMicDevice,
    selectSpeakerDevice,
    testSpeaker,
    callMinimized,
    setCallMinimized,
    callMaximized,
    setCallMaximized,
    callSeconds,
    micMuted,
    camOff,
    isScreenSharing,
    hasRemoteVideo,
    screenPickerOpen,
    screenPickerLoading,
    screenPickerError,
    displaySources,
    openScreenPicker,
    closeScreenPicker,
    selectAndStartScreenShare,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    remoteVideoRef,
    localVideoRef,
  } = comm;

  const handleConfirmShare = async () => {
    const id = selectedSourceId || displaySources?.[0]?.id;
    if (!id) return;
    await selectAndStartScreenShare(id);
    setSelectedSourceId(null);
  };

  return createPortal(
    <>
      {/* 1. Bottom-Right Incoming Call Notification (visible on EVERY page!) */}
      {incomingCall && !activeCall && (
        <div className="fixed bottom-5 right-5 z-[10070] w-[320px] rounded-[18px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] shadow-[0_24px_60px_-14px_rgba(15,23,42,0.55)] p-4 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <UserAvatar
                src={incomingCall.fromUser?.profile_image_url}
                name={incomingCall.fromUser?.employee_name}
                className="w-12 h-12 ring-2 ring-emerald-500/70"
                textClassName="text-sm"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                {incomingCall.callType === 'VIDEO' ? (
                  <Video className="w-2.5 h-2.5" />
                ) : (
                  <Phone className="w-2.5 h-2.5" />
                )}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                Incoming {incomingCall.callType === 'VIDEO' ? 'Video' : 'Audio'} Call
              </div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {incomingCall.fromUser?.employee_name || 'Employee'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={rejectIncomingCall}
              className="flex-1 h-9 rounded-[10px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Reject
            </button>
            <button
              type="button"
              onClick={acceptIncomingCall}
              className="flex-1 h-9 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Accept
            </button>
          </div>
        </div>
      )}

      {/* 2. Compact Ongoing Call Pill when Minimized */}
      {activeCall && callMinimized && (
        <button
          type="button"
          onClick={() => setCallMinimized(false)}
          className="fixed bottom-5 right-5 z-[10070] h-12 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-xl flex items-center gap-3 cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs font-semibold truncate max-w-[160px]">
            {activeCall.peerUser?.employee_name}
          </span>
          <span className="text-[11px] font-mono opacity-90">
            {activeCall.status === 'CONNECTED' ? formatDuration(callSeconds) : 'Calling...'}
          </span>
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      )}

      {/* 3. Active Call Window (Mini Floating OR Full-Screen Maximized — NEVER recreates WebRTC!) */}
      {activeCall && (
        <div
          className={
            callMinimized
              ? 'hidden'
              : callMaximized
              ? 'fixed inset-0 z-[10070] bg-slate-950 text-white flex flex-col'
              : 'fixed bottom-5 right-5 z-[10070] w-[380px] sm:w-[440px] rounded-[20px] bg-slate-950 text-white border border-slate-700 shadow-[0_28px_70px_-14px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col'
          }
        >
          {/* Header */}
          <div className="px-4 py-3 flex items-center justify-between gap-2 bg-slate-900 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar
                src={activeCall.peerUser?.profile_image_url}
                name={activeCall.peerUser?.employee_name}
                className="w-8 h-8"
                textClassName="text-xs"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {activeCall.peerUser?.employee_name}
                </div>
                <div className="text-[10.5px] text-slate-400 tabular-nums">
                  {activeCall.status === 'NO_ANSWER'
                    ? 'No Answer · Currently Unavailable'
                    : remoteOnHold
                    ? 'On Hold'
                    : activeCall.status === 'CONNECTED'
                    ? `Connected · ${formatDuration(callSeconds)}`
                    : 'Calling...'}
                  {isScreenSharing && ' · You are sharing'}
                  {(rcActiveOwner || rcActiveViewer) && ' · Remote Control Active'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  refreshAudioDevices?.();
                  setAudioSettingsOpen((v) => !v);
                }}
                title="Audio Device Settings"
                className={`p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer ${
                  audioSettingsOpen ? 'text-[#60A5FA] bg-slate-800' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCallMaximized((v) => !v)}
                title={callMaximized ? 'Restore Mini Call Window' : 'Maximize Call Window'}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                {callMaximized ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCallMaximized(false);
                  setCallMinimized(true);
                }}
                title="Minimize Call Window"
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Media Stage */}
          <div
            className={`relative bg-slate-950 flex items-center justify-center overflow-hidden ${
              callMaximized ? 'flex-1 min-h-0' : 'aspect-video'
            }`}
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`w-full h-full object-contain ${hasRemoteVideo ? 'opacity-100' : 'opacity-0'}`}
            />

            {/* Friendly waiting state instead of blank black screen */}
            {!hasRemoteVideo && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
                <UserAvatar
                  src={activeCall.peerUser?.profile_image_url}
                  name={activeCall.peerUser?.employee_name}
                  className={callMaximized ? 'w-24 h-24 ring-4 ring-slate-800' : 'w-16 h-16 ring-2 ring-slate-800'}
                  textClassName={callMaximized ? 'text-2xl' : 'text-lg'}
                />
                <div>
                  <div className="text-sm font-semibold text-white">
                    {activeCall.peerUser?.employee_name || 'Employee'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {activeCall.status === 'NO_ANSWER'
                      ? `${activeCall.peerUser?.employee_name || 'Employee'} is currently unavailable. Please try again later.`
                      : remoteOnHold
                      ? 'Call placed on hold by the other participant'
                      : activeCall.status === 'CONNECTED'
                      ? activeCall.callType === 'VIDEO'
                        ? 'Waiting for remote video or shared screen...'
                        : 'Audio call connected · No screen being shared yet'
                      : 'Ringing...'}
                  </div>
                </div>
              </div>
            )}

            {activeCall.callType === 'VIDEO' && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`absolute bottom-3 right-3 rounded-[10px] object-cover border border-white/50 bg-black shadow-lg ${
                  callMaximized ? 'w-44 h-28' : 'w-24 h-16'
                }`}
              />
            )}
            {isScreenSharing && (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10.5px] font-bold shadow">
                You are sharing your screen
              </span>
            )}
            {(rcActiveOwner || rcActiveViewer) && (
              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-amber-600 text-white text-[10.5px] font-bold shadow">
                Remote Control Active
              </span>
            )}
          </div>

          {/* Held Call Switch Bar */}
          {heldCall && (
            <div className="px-4 py-2 bg-slate-800/95 border-t border-slate-700 flex items-center justify-between gap-2 text-xs shrink-0">
              <span className="truncate text-slate-200">
                On Hold: <strong>{heldCall.peerUser?.employee_name}</strong>
              </span>
              <button
                type="button"
                onClick={switchCalls}
                className="px-2.5 py-1 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Switch Call
              </button>
            </div>
          )}

          {/* Remote Control Incoming Permission Banner (Screen Owner) */}
          {rcIncomingRequest && (
            <div className="px-4 py-2.5 bg-amber-950/90 border-t border-amber-700/70 flex items-center justify-between gap-2 text-xs shrink-0">
              <span className="truncate text-amber-100">
                <strong>{rcIncomingRequest.fromUser?.employee_name || 'Employee'}</strong> wants to control your screen.
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={denyRemoteControl}
                  className="px-2.5 py-1 rounded-[7px] bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Deny
                </button>
                <button
                  type="button"
                  onClick={allowRemoteControl}
                  className="px-2.5 py-1 rounded-[7px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Allow
                </button>
              </div>
            </div>
          )}

          {/* Audio Device Settings Bar (System Default + Available Mics/Speakers) */}
          {audioSettingsOpen && (
            <div className="px-4 py-3 bg-slate-900/95 border-t border-slate-700 space-y-2.5 text-xs shrink-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Microphone
                  </label>
                  <select
                    value={selectedMicId}
                    onChange={(e) => selectMicDevice(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-slate-600 text-xs text-white"
                  >
                    <option value="">System Default</option>
                    {audioInputDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Speaker
                  </label>
                  <select
                    value={selectedSpeakerId}
                    onChange={(e) => selectSpeakerDevice(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg bg-slate-800 border border-slate-600 text-xs text-white"
                  >
                    <option value="">System Default</option>
                    {audioOutputDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={testSpeaker}
                  className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Test Speaker
                </button>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-center gap-2 shrink-0">
            {activeCall.status === 'NO_ANSWER' ? (
              <button
                type="button"
                onClick={dismissNoAnswer}
                className="h-10 px-5 rounded-full bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-white cursor-pointer"
              >
                Dismiss
              </button>
            ) : (
              <>
            <button
              type="button"
              onClick={toggleMic}
              title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`h-10 w-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                micMuted ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-700 hover:bg-slate-600'
              }`}
            >
              {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            {activeCall.callType === 'VIDEO' && (
              <button
                type="button"
                onClick={toggleCam}
                title={camOff ? 'Turn camera on' : 'Turn camera off'}
                className={`h-10 w-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  camOff ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-700 hover:bg-slate-600'
                }`}
              >
                {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={toggleScreenShare}
              title={isScreenSharing ? 'Stop Sharing Screen' : 'Share Screen'}
              className={`h-10 px-3.5 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                isScreenSharing ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-700 hover:bg-slate-600'
              }`}
            >
              {isScreenSharing ? (
                <>
                  <MonitorOff className="w-4 h-4" />
                  <span className="hidden sm:inline">Stop Sharing</span>
                </>
              ) : (
                <>
                  <MonitorUp className="w-4 h-4" />
                  <span className="hidden sm:inline">Share Screen</span>
                </>
              )}
            </button>
            {/* Remote Control Action Buttons */}
            {rcActiveOwner && (
              <button
                type="button"
                onClick={revokeRemoteControl}
                className="h-10 px-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                Revoke Control
              </button>
            )}
            {!isScreenSharing && hasRemoteVideo && !rcActiveViewer && (
              <button
                type="button"
                disabled={rcPendingRequest}
                onClick={requestRemoteControl}
                className="h-10 px-3 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
              >
                {rcPendingRequest ? 'Waiting...' : 'Request Control'}
              </button>
            )}
            {rcActiveViewer && (
              <button
                type="button"
                onClick={releaseRemoteControl}
                className="h-10 px-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                Release Control
              </button>
            )}
            <button
              type="button"
              onClick={() => setCallMaximized((v) => !v)}
              title={callMaximized ? 'Restore Mini View' : 'Full Screen View'}
              className="h-10 w-10 rounded-full bg-slate-700 hover:bg-slate-600 flex items-center justify-center cursor-pointer transition-colors"
            >
              {callMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={endActiveCall}
              title="End Call"
              className="h-10 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              End Call
            </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4. Electron Desktop Screen / Window Selection Modal */}
      {screenPickerOpen && (
        <div className="fixed inset-0 z-[10090] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#304363] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Choose What to Share
                </h3>
                <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
                  Select an entire screen, application window, or the AttendFlow window
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openScreenPicker}
                  title="Refresh sources"
                  className="p-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${screenPickerLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={closeScreenPicker}
                  className="p-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {screenPickerLoading ? (
                <div className="h-48 flex flex-col items-center justify-center gap-2 text-xs text-[#64748B]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
                  Scanning available screens and windows...
                </div>
              ) : screenPickerError ? (
                <div className="h-48 flex flex-col items-center justify-center gap-2 text-center px-4">
                  <div className="text-xs font-semibold text-rose-600">{screenPickerError}</div>
                  <button
                    type="button"
                    onClick={openScreenPicker}
                    className="h-8 px-3 rounded-lg bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              ) : displaySources.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-xs text-[#64748B]">
                  No capture sources available.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {displaySources.map((src) => {
                    const isSelected = (selectedSourceId || displaySources[0]?.id) === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setSelectedSourceId(src.id)}
                        className={`text-left rounded-[12px] p-2 border-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#2563EB] bg-blue-50/60 dark:bg-blue-950/40'
                            : 'border-[#E2E8F0] dark:border-[#304363] hover:border-[#94A3B8]'
                        }`}
                      >
                        <div className="aspect-video rounded-[8px] overflow-hidden bg-slate-900 flex items-center justify-center mb-2">
                          {src.thumbnailDataUrl ? (
                            <img
                              src={src.thumbnailDataUrl}
                              alt={src.name}
                              className="w-full h-full object-contain"
                            />
                          ) : src.kind === 'screen' ? (
                            <Monitor className="w-8 h-8 text-slate-400" />
                          ) : (
                            <AppWindow className="w-8 h-8 text-slate-400" />
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {src.kind === 'screen' ? (
                            <Monitor className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                          ) : (
                            <AppWindow className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span className="text-[11.5px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {src.name}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                          {src.kind === 'screen'
                            ? 'Entire Screen'
                            : src.isSelfWindow
                            ? 'AttendFlow Window'
                            : 'Application Window'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-[#304363] flex items-center justify-end gap-2 bg-[#F8FAFC] dark:bg-[#0F172A]/40">
              <button
                type="button"
                onClick={closeScreenPicker}
                className="h-9 px-4 rounded-[10px] border border-[#CBD5E1] dark:border-[#334155] text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-white dark:hover:bg-[#1E2E4A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={screenPickerLoading || displaySources.length === 0}
                onClick={handleConfirmShare}
                className="h-9 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MonitorUp className="w-3.5 h-3.5" />
                Share Selected
              </button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
