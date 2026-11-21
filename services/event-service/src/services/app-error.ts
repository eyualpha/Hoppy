export class AppError extends Error {
  public readonly errorCode: string;

  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code = 'EVENT_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
    this.errorCode = code;
  }
}
