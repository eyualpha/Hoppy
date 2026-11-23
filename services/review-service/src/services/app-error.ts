export class AppError extends Error {
  public readonly errorCode: string;

  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code = 'REVIEW_ERROR',
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.errorCode = code;
  }
}
