// Frontend ↔ Go event contract, mirroring the constants in internal/session.
export const SESSION_OUTPUT_EVENT = "session:output";
export const SESSION_EXIT_EVENT = "session:exit";
export const HOST_KEY_PROMPT_EVENT = "ssh:host-key-prompt";
export const SFTP_PROGRESS_EVENT = "sftp:progress";
export const SFTP_FILES_DROPPED_EVENT = "sftp:files-dropped";

export interface SessionOutputPayload {
  id: string;
  data: string;
}

export interface SessionExitPayload {
  id: string;
  status: number;
}

/** A TOFU prompt: an SSH dial is blocked until accept/reject settles it.
 *  paneId names the pane whose dial is blocked (two panes may dial the
 *  same Profile at once). */
export interface HostKeyPromptPayload {
  promptId: string;
  profileId: string;
  paneId: string;
  host: string;
  port: number;
  fingerprint: string;
}

/** A chunk of an SFTP upload/download has moved. id is the session,
 *  name the file's base name, done/total the bytes in flight and the
 *  file's size. */
export interface SFTPProgressPayload {
  id: string;
  name: string;
  done: number;
  total: number;
}

/** OS files were dropped on an element marked data-file-drop-target.
 *  files are local paths; elementId names the element that received the
 *  drop, so only the panel that owns it reacts. */
export interface SFTPFilesDroppedPayload {
  files: string[];
  elementId: string;
}
