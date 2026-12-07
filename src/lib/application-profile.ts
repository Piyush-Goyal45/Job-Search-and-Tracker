import { z } from "zod";

const text = z.string().trim().max(240);
const year = z.string().trim().regex(/^(?:\d{4})?$/);
const month = z.string().trim().regex(/^(?:\d{4}-(?:0[1-9]|1[0-2]))?$/);
export const addressSchema = z.object({
  line1: text, line2: text, city: text, state: text, postal_code: text, country: text,
});
const exactDate = z.union([z.literal(""), z.iso.date()]);
export const educationSchema = z.object({
  institution: text, qualification: text, field: text, location: text,
  start_month: month, end_year: year, start_date: exactDate.optional(), end_date: exactDate.optional(), grade: text,
});
export const employmentSchema = z.object({
  company: text, title: text, industry: text, location: text,
  start_month: month, end_month: month, current: z.boolean(), summary: z.string().trim().max(1500),
});
export const applicationProfileSchema = z.object({
  honorific: z.enum(["", "Mr.", "Ms.", "Mrs.", "Mx.", "Dr."]),
  unlabeled_address: z.enum(["current", "permanent"]),
  skill_aliases: z.array(text.min(1).refine((value) => value.split("|").map((part) => part.trim()).filter(Boolean).length >= 2, "Use Canonical skill | Alternate name")).max(100),
  current_address: addressSchema,
  permanent_address: addressSchema,
  education_history: z.array(educationSchema).max(15),
  employment_history: z.array(employmentSchema).max(20),
  skills: z.array(text.min(1)).max(100),
  industries: z.array(text.min(1)).max(20),
  specializations: z.array(text.min(1)).max(20),
});
export type ApplicationProfile = z.infer<typeof applicationProfileSchema>;
export const EMPTY_ADDRESS = { line1: "", line2: "", city: "", state: "", postal_code: "", country: "" };
export const EMPTY_EDUCATION = { institution: "", qualification: "", field: "", location: "", start_month: "", end_year: "", start_date: "", end_date: "", grade: "" };
export const EMPTY_EMPLOYMENT = { company: "", title: "", industry: "", location: "", start_month: "", end_month: "", current: false, summary: "" };
export const EMPTY_APPLICATION_PROFILE: ApplicationProfile = {
  honorific: "", unlabeled_address: "current", skill_aliases: [],
  current_address: EMPTY_ADDRESS, permanent_address: EMPTY_ADDRESS,
  education_history: [], employment_history: [], skills: [], industries: [], specializations: [],
};
