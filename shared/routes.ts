
import { z } from 'zod';
import { insertLocationSchema, insertProjectSchema, insertProgressLogSchema, insertWorkItemSchema, insertAddendumSchema, insertProjectEventSchema, locations, projects, progressLogs, workItems, projectAddendums, projectEvents } from './schema';

export const api = {
  locations: {
    list: {
      method: 'GET' as const,
      path: '/api/locations',
      responses: {
        200: z.array(z.custom<typeof locations.$inferSelect>()),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/locations/:id',
      responses: {
        200: z.custom<typeof locations.$inferSelect>(),
        404: z.object({ message: z.string() }),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/locations',
      input: insertLocationSchema,
      responses: {
        201: z.custom<typeof locations.$inferSelect>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/locations/:id',
      input: insertLocationSchema.partial(),
      responses: {
        200: z.custom<typeof locations.$inferSelect>(),
        404: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/locations/:id',
      responses: {
        204: z.void(),
        400: z.object({ message: z.string() }),
      },
    },
  },
  projects: {
    list: {
      method: 'GET' as const,
      path: '/api/projects',
      responses: {
        200: z.array(z.custom<typeof projects.$inferSelect>()),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/projects/:id',
      responses: {
        200: z.custom<typeof projects.$inferSelect>(),
        404: z.object({ message: z.string() }),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects',
      input: insertProjectSchema.extend({
        workItems: z.array(z.object({
          name: z.string(),
          weight: z.number(),
        })).optional(),
      }),
      responses: {
        201: z.custom<typeof projects.$inferSelect>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/projects/:id',
      input: insertProjectSchema.partial().extend({
        workItems: z.array(z.object({
          id: z.number().optional(),
          name: z.string(),
          weight: z.number(),
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })).optional(),
      }),
      responses: {
        200: z.custom<typeof projects.$inferSelect>(),
        404: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/projects/:id',
      responses: {
        204: z.void(),
        404: z.object({ message: z.string() }),
      },
    },
  },
  progress: {
    list: {
      method: 'GET' as const,
      path: '/api/projects/:id/progress',
      responses: {
        200: z.array(z.custom<typeof progressLogs.$inferSelect>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects/:id/progress',
      // We accept body without projectId, as it's in the URL
      input: insertProgressLogSchema.omit({ projectId: true }),
      responses: {
        201: z.custom<typeof progressLogs.$inferSelect>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/progress/:id',
      input: insertProgressLogSchema.partial(),
      responses: {
        200: z.custom<typeof progressLogs.$inferSelect>(),
        400: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/progress/:id',
      responses: {
        204: z.void(),
        500: z.object({ message: z.string() }),
      },
    },
  },
  workItems: {
    list: {
      method: 'GET' as const,
      path: '/api/projects/:id/work-items',
      responses: {
        200: z.array(z.object({
          id: z.number(),
          projectId: z.number(),
          name: z.string(),
          weight: z.number(),
          startDate: z.string().nullable(),
          endDate: z.string().nullable(),
          currentProgress: z.number(),
        })),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/work-items/:id',
      input: z.object({
        progress: z.number().min(0).max(100),
        date: z.string().min(1).optional(),
      }),
      responses: {
        200: z.custom<typeof workItems.$inferSelect>(),
        404: z.object({ message: z.string() }),
      },
    },
  },
  addendums: {
    list: {
      method: 'GET' as const,
      path: '/api/projects/:id/addendums',
      responses: {
        200: z.array(z.custom<typeof projectAddendums.$inferSelect>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects/:id/addendums',
      input: insertAddendumSchema.omit({ projectId: true }),
      responses: {
        201: z.custom<typeof projectAddendums.$inferSelect>(),
      },
    },
  },
  events: {
    list: {
      method: 'GET' as const,
      path: '/api/projects/:id/events',
      responses: {
        200: z.array(z.custom<typeof projectEvents.$inferSelect>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects/:id/events',
      input: insertProjectEventSchema.omit({ projectId: true, createdAt: true }),
      responses: {
        201: z.custom<typeof projectEvents.$inferSelect>(),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/events/:id',
      responses: {
        204: z.void(),
      },
    },
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
