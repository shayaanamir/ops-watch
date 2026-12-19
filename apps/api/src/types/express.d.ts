declare global {
  namespace Express {
    interface Request {
      /** Set by the requestId middleware; echoed in the X-Request-Id header and error bodies. */
      requestId: string;
      /** The unparsed JSON body, kept so webhook signatures can be verified. */
      rawBody?: Buffer;
    }
  }
}

export {};
