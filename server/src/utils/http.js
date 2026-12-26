export class ApiError extends Error {
  constructor(status, message, errors = []) {
    super(message);
    Object.assign(this, { status, errors });
  }
}
export const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);
export const send = (res, data, message = 'OK', status = 200) =>
  res.status(status).json({ success: true, data, message });
