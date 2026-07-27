import * as vscode from 'vscode';
import { StatusBarManager } from './statusBar';
import { PlaybackManager } from './playbackManager';
import { TrackSyncManager } from './trackSyncManager';
import { LibraryFetcher } from './libraryFetcher';
import { LockInMode } from './lockInMode';

let statusBarManager: StatusBarManager;
let playbackManager: PlaybackManager;
let trackSyncManager: TrackSyncManager;
let libraryFetcher: LibraryFetcher;
let lockInMode: LockInMode;

export function activate(context: vscode.ExtensionContext) {
  console.log('Musiker extension is now active');

  // Initialize managers
  statusBarManager = new StatusBarManager(context);
  playbackManager = new PlaybackManager(context, statusBarManager);
  trackSyncManager = new TrackSyncManager(context, playbackManager);
  libraryFetcher = new LibraryFetcher();
  lockInMode = new LockInMode(context, playbackManager);

  // Load saved tracks on startup
  const savedTracks = context.globalState.get<any[]>('musiker.tracks', []);
  if (savedTracks.length > 0) {
    console.log('[Musiker] Loading', savedTracks.length, 'saved tracks on startup');
    playbackManager.setTracks(savedTracks);
  }

  // Register commands
  const toggleCommand = vscode.commands.registerCommand('musiker.togglePlayPause', () => {
    playbackManager.togglePlayPause();
  });

  const openTrackSyncCommand = vscode.commands.registerCommand('musiker.openTrackSync', () => {
    trackSyncManager.showPanel();
  });

  const openPlaybackPanelCommand = vscode.commands.registerCommand('musiker.openPlaybackPanel', () => {
    playbackManager.showPanel();
  });

  const nextTrackCommand = vscode.commands.registerCommand('musiker.nextTrack', () => {
    playbackManager.nextTrack();
  });

  const previousTrackCommand = vscode.commands.registerCommand('musiker.previousTrack', () => {
    playbackManager.previousTrack();
  });

  const toggleShuffleCommand = vscode.commands.registerCommand('musiker.toggleShuffle', () => {
    playbackManager.toggleShuffle();
  });

  const toggleLoopCommand = vscode.commands.registerCommand('musiker.toggleLoop', () => {
    playbackManager.toggleLoop();
  });

  // Register disposables
  context.subscriptions.push(
    toggleCommand,
    openTrackSyncCommand,
    openPlaybackPanelCommand,
    nextTrackCommand,
    previousTrackCommand,
    toggleShuffleCommand,
    toggleLoopCommand,
    statusBarManager,
    playbackManager,
    trackSyncManager,
    lockInMode
  );
}

export function deactivate() {
  console.log('Musiker extension is now deactivated');
}
