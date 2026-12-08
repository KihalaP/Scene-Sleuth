import { DIFFICULTY_LEVELS, GameRules, MAX_SECTIONS, TextLimits, VideoLimits } from '../shared/constants';
import type { AdminGameInput, AdminVideoRef, Difficulty, VideoUploadInit } from '../shared/types';
import { badRequest } from './errors';

/** Centralised validation of untrusted request input. Every parser throws AppError(bad_request). */

type Json = unknown;

function asObject(value: Json, what = 'Request body'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest(`${what} must be an object.`);
  return value as Record<string, unknown>;
}

function str(value: unknown, field: string, max: number, { required = true } = {}): string {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${field} is required.`);
    return '';
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be text.`);
  const trimmed = value.trim();
  if (required && trimmed.length === 0) throw badRequest(`${field} is required.`);
  if (trimmed.length > max) throw badRequest(`${field} must be at most ${max} characters.`);
  return trimmed;
}

function num(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw badRequest(`${field} must be a number.`);
  if (value < min || value > max) throw badRequest(`${field} must be between ${min} and ${max}.`);
  return value;
}

function strList(value: unknown, field: string, maxItems: number, maxLen: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest(`${field} must be a list.`);
  const items = value.map((v, i) => str(v, `${field} #${i + 1}`, maxLen, { required: false })).filter(Boolean);
  if (items.length > maxItems) throw badRequest(`${field} can have at most ${maxItems} entries.`);
  return [...new Set(items)];
}

const ID_PATTERN = /^[a-z0-9]{8,40}$/;
export function parseId(value: unknown, what = 'id'): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) throw badRequest(`Invalid ${what}.`);
  return value;
}

export function parseSection(body: Json): number {
  const { section } = asObject(body);
  // The exact upper bound depends on the player's level and is checked in PlayerProgress.
  if (typeof section !== 'number' || !Number.isInteger(section) || section < 0 || section >= MAX_SECTIONS) {
    throw badRequest(`Section must be a whole number from 0 to ${MAX_SECTIONS - 1}.`);
  }
  return section;
}

export function parseSeconds(body: Json, field = 'seconds'): number {
  const value = asObject(body)[field];
  return num(value, field, 0, VideoLimits.maxDurationSeconds);
}

export function parseGuess(body: Json): string {
  const guess = str(asObject(body).guess, 'Guess', GameRules.maxGuessLength);
  return guess;
}

export function parseDifficulty(body: Json): Difficulty {
  const { difficulty } = asObject(body);
  if (typeof difficulty !== 'string' || !DIFFICULTY_LEVELS.includes(difficulty as Difficulty)) {
    throw badRequest('Difficulty must be easy, medium or hard.');
  }
  return difficulty as Difficulty;
}
const BUNDLED_PATH = /^videos\/[a-z0-9][a-z0-9_-]{5,63}\.(mp4|webm)$/;

function parseVideoRef(value: unknown): AdminVideoRef | null {
  if (value === null || value === undefined) return null;
  const v = asObject(value, 'video');
  if (v.kind === 'stored') return { kind: 'stored', videoId: parseId(v.videoId, 'video id') };
  if (v.kind === 'bundled') {
    const path = str(v.path, 'Bundled video path', 80).replace(/^\/+/, '');
    if (!BUNDLED_PATH.test(path)) {
      throw badRequest('Bundled path must look like videos/<opaque-name>.mp4 (lowercase, no spoilers in the name).');
    }
    const mimeType = path.endsWith('.webm') ? 'video/webm' : 'video/mp4';
    return {
      kind: 'bundled',
      path,
      mimeType,
      durationSeconds: num(v.durationSeconds, 'Duration', VideoLimits.minDurationSeconds, VideoLimits.maxDurationSeconds),
      width: Math.round(num(v.width, 'Width', VideoLimits.minWidth, VideoLimits.maxWidth)),
      height: Math.round(num(v.height, 'Height', VideoLimits.minHeight, VideoLimits.maxHeight)),
    };
  }
  throw badRequest('Unknown video kind.');
}

export function parseGameInput(body: Json): AdminGameInput {
  const b = asObject(body);
  return {
    publicTitle: str(b.publicTitle, 'Public title', TextLimits.publicTitle),
    description: str(b.description, 'Description', TextLimits.description, { required: false }),
    answer: str(b.answer, 'Movie title', TextLimits.answer),
    alternativeAnswers: strList(b.alternativeAnswers, 'Alternative titles', TextLimits.alternatives, TextLimits.answer),
    hints: strList(b.hints, 'Hints', TextLimits.hints, TextLimits.hint),
    video: parseVideoRef(b.video),
  };
}

export function parseUploadInit(body: Json): VideoUploadInit {
  const b = asObject(body);
  const mimeType = str(b.mimeType, 'File type', 40).toLowerCase();
  if (!VideoLimits.allowedMimeTypes.includes(mimeType)) {
    throw badRequest('Unsupported video format. Upload an MP4 (H.264/AAC recommended) or WebM file.');
  }
  return {
    mimeType,
    byteLength: Math.round(num(b.byteLength, 'File size', 1, VideoLimits.maxBytes)),
    durationSeconds: num(b.durationSeconds, 'Duration', VideoLimits.minDurationSeconds, VideoLimits.maxDurationSeconds),
    width: Math.round(num(b.width, 'Width', VideoLimits.minWidth, VideoLimits.maxWidth)),
    height: Math.round(num(b.height, 'Height', VideoLimits.minHeight, VideoLimits.maxHeight)),
    fileName: str(b.fileName, 'File name', 200, { required: false }),
  };
}

export function parseChunk(body: Json): string {
  const { data } = asObject(body);
  if (typeof data !== 'string' || data.length === 0) throw badRequest('Chunk data is required.');
  if (data.length > Math.ceil(VideoLimits.chunkBytes / 3) * 4 + 4) throw badRequest('Chunk is too large.');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw badRequest('Chunk must be base64.');
  return data;
}

export function parseConfirmTitle(body: Json): string {
  return str(asObject(body).confirmTitle, 'Confirmation', TextLimits.publicTitle);
}
