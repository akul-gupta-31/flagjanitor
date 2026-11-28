/** Error returned to the browser as {error:{code,message}} with an HTTP status. Server only. */
export class ServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export const fail = (status: number, code: string, message: string, details?: unknown): never => {
  throw new ServiceError(status, code, message, details);
};
