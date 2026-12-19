import { z } from "zod";

const SLUG_REGEX = /^[a-z0-9-]+$/;

export const QuizQuestionSchema = z
  .object({
    question: z.string().min(5),
    options: z.array(z.string().min(1)).min(3).max(5),
    answer: z.number().int().min(0).max(4),
    explanation: z.string().min(10),
  })
  .refine((q) => q.answer < q.options.length, {
    message: "answer index must be within options bounds",
  })
  .refine((q) => new Set(q.options.map((o) => o.trim().toLowerCase())).size === q.options.length, {
    message: "quiz options must not contain duplicates",
  });

export const ScenarioSchema = z.object({
  prompt: z.string().min(20),
  hints: z.array(z.string().min(5)).min(1).max(5),
  answer: z.string().min(20),
});

export const TradeoffSchema = z.object({
  constraint: z.string().min(15),
  decision: z.string().min(15),
  tradeoffAccepted: z.string().min(15),
  flipCondition: z.string().min(15),
});

export const TopicSourceSchema = z.object({
  title: z.string().min(3),
  org: z.string().min(2),
  url: z
    .string()
    .url()
    .refine((u) => u.startsWith("https://"), {
      message: "Source URL must use https://",
    }),
  type: z.enum(["standard", "official-doc", "engineering-guide", "paper"]).optional(),
  verifiedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "verifiedAt must use YYYY-MM-DD")
    .optional(),
});

export const TopicFrontmatterSchema = z.object({
  slug: z.string().regex(SLUG_REGEX, "Invalid slug format"),
  number: z.number().int().min(1).max(500),
  title: z.string().min(1),
  track: z.string().regex(SLUG_REGEX),
  summary: z.string().min(10),
  author: z.string().min(1).optional(),
  publishedAt: z.string().min(4).optional(),
  updatedAt: z.string().min(4).optional(),
  verifiedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "verifiedAt must use YYYY-MM-DD")
    .optional(),
  sources: z.array(TopicSourceSchema).min(1).optional(),
  prerequisites: z.array(z.string().regex(SLUG_REGEX)),
  related: z.array(z.string().regex(SLUG_REGEX)).min(2),
  quiz: z.object({
    beginner: z.array(QuizQuestionSchema).length(3),
    intermediate: z.array(QuizQuestionSchema).length(3),
  }),
  scenario: ScenarioSchema,
  tradeoff: TradeoffSchema.optional(),
});

export type TopicSource = z.infer<typeof TopicSourceSchema>;
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type Tradeoff = z.infer<typeof TradeoffSchema>;
export type TopicFrontmatter = z.infer<typeof TopicFrontmatterSchema>;

export const MAX_PROGRESS_IMPORT_BYTES = 512 * 1024;

export const ProgressDataSchema = z.object({
  version: z.literal(1),
  preferredLevel: z.enum(["beginner", "intermediate"]).optional(),
  completed: z.array(z.string().regex(SLUG_REGEX)).max(500),
  bookmarked: z.array(z.string().regex(SLUG_REGEX)).max(500),
  visited: z
    .array(
      z.object({
        slug: z.string().regex(SLUG_REGEX),
        at: z.number().finite().nonnegative(),
      })
    )
    .max(500),
  quizzes: z
    .record(
      z.string().regex(SLUG_REGEX),
      z.object({
        beginner: z.number().min(0).max(100).optional(),
        intermediate: z.number().min(0).max(100).optional(),
      })
    )
    .refine((obj) => Object.keys(obj).length <= 500, {
      message: "Too many quiz entries",
    }),
});

export type ProgressData = z.infer<typeof ProgressDataSchema>;
