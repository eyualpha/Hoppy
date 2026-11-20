export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code = 'EVENT_ERROR',
  ) {
    super(message);
  }
}
