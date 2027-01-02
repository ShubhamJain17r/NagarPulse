import { z } from 'zod';

export const CityCodeSchema = z.enum(['LKO', 'VNS', 'KNU']);
export const AreaTypeSchema = z.enum(['urban', 'rural']);
export const LanguageSchema = z.enum(['hi', 'en']);
export const CivicCategorySchema = z.enum([
  'pothole',
  'garbage',
  'drainage',
  'streetlight',
  'water_supply',
  'hazard',
]);
export const SeverityLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const LoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(64),
  password: z.string().min(1, 'Password is required').max(128),
});

export const TriageRequestSchema = z.object({
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  language: LanguageSchema.optional().default('hi'),
  addressLabel: z.string().trim().max(300).optional(),
  imageDataUrl: z.string().optional(),
  imageBase64: z.string().optional(),
  imageMime: z.string().trim().max(64).optional(),
});

export const LocationHierarchySchema = z.object({
  district: z.string().trim().min(1).max(120),
  wardName: z.string().trim().max(120).nullable().optional(),
  block: z.string().trim().max(120).nullable().optional(),
  gramPanchayat: z.string().trim().max(120).nullable().optional(),
  village: z.string().trim().max(120).nullable().optional(),
  landmark: z.string().trim().max(200).nullable().optional(),
});

/**
 * Strict citizen submission schema.
 * Server-authority triage fields (`severity`, `urgencyScore`, `classificationSource`,
 * `humanVerified`, `aiConfidence`) are intentionally omitted so client-spoofed values
 * are stripped and never trusted.
 */
export const CreateIncidentSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  isPrivate: z.boolean().optional().default(false),
  cityCode: CityCodeSchema,
  title: z.string().trim().min(3, 'Title is required').max(200),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2500),
  lat: z.number().finite().min(23.5).max(31.5),
  lng: z.number().finite().min(76.5).max(85.0),
  areaType: AreaTypeSchema,
  addressLabel: z.string().trim().min(2).max(350),
  locationHierarchy: LocationHierarchySchema.optional(),
  reporterName: z.string().trim().max(120).nullable().optional(),
  reporterPhone: z.string().trim().max(32).nullable().optional(),
  language: LanguageSchema.optional().default('hi'),
  imageDataUrl: z.string().optional(),
  imageBase64: z.string().optional(),
  imageMime: z.string().trim().max(64).optional(),
});

export const VerifyIncidentSchema = z.object({
  category: CivicCategorySchema.optional(),
  severity: SeverityLevelSchema.optional(),
  urgencyScore: z.number().int().min(1).max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export const ResolveIncidentSchema = z.object({
  resolutionNote: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
});

export const OptimizeDispatchSchema = z.object({
  cityCode: z.enum(['LKO', 'VNS', 'KNU', 'ALL']).optional().default('LKO'),
});

export const SimulateDispatchSchema = z.object({
  cityCode: z.enum(['LKO', 'VNS', 'KNU', 'ALL']).optional().default('LKO'),
  demandMultiplier: z.number().finite().min(1.0).max(2.5).default(1.0),
  disabledVehicleIds: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
  extraRapidVans: z.number().int().min(0).max(3).optional().default(0),
});

export const LookupRefSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^NP-(LKO|VNS|KNU)-[0-9A-HJKMNP-TV-Z]{6,}$/, 'Invalid reference code format');
