// An error whose message is already written for the admin (client-side checks, upload failures).
// Everything else goes through errorMessage() so backend codes get their mapped text.
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}
