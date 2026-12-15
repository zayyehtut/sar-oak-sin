export class SarOakError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "saroak_error") {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
  }
}

export class ValidationError extends SarOakError {
  constructor(message: string) {
    super(message, 400, "validation_error");
  }
}

export class UnauthorizedError extends SarOakError {
  constructor(message = "Authentication required") {
    super(message, 401, "unauthorized");
  }
}

export class ForbiddenError extends SarOakError {
  constructor(message = "Access forbidden") {
    super(message, 403, "forbidden");
  }
}

export class NotFoundError extends SarOakError {
  constructor(message = "Resource not found") {
    super(message, 404, "not_found");
  }
}

export class ConflictError extends SarOakError {
  constructor(message: string) {
    super(message, 409, "conflict");
  }
}

export class InvalidStateError extends SarOakError {
  constructor(message: string) {
    super(message, 409, "invalid_state");
  }
}

export class QuotaExceededError extends SarOakError {
  constructor(message: string) {
    super(message, 429, "quota_exceeded");
  }
}

export class UploadError extends SarOakError {
  constructor(message: string) {
    super(message, 400, "upload_error");
  }
}

export class BlobError extends SarOakError {
  constructor(message: string) {
    super(message, 502, "blob_error");
  }
}
