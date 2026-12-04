// Generated from the versioned OpenAPI JobInput.
export const jobInputs = {
  "max_depth": {
    "minimum": 0,
    "maximum": 5,
    "default": 0
  },
  "max_duration_seconds": {
    "minimum": 5,
    "maximum": 900,
    "default": 120
  },
  "max_pages": {
    "minimum": 1,
    "maximum": 100,
    "default": 10
  },
  "max_pagination_pages": {
    "minimum": 0,
    "maximum": 100,
    "default": 0
  },
  "max_retries": {
    "minimum": 0,
    "maximum": 3,
    "default": 1
  }
} as const
