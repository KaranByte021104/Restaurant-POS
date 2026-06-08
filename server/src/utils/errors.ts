import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string,
  ) {
    super(message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(404, "NotFoundError", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(403, "ForbiddenError", message);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed") {
    super(422, "ValidationError", message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict") {
    super(409, "ConflictError", message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = "Too many requests") {
    super(429, "TooManyRequestsError", message);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable") {
    super(503, "ServiceUnavailableError", message);
  }
}

function prismaUniqueMessage(err: Prisma.PrismaClientKnownRequestError): string {
  const meta = err.meta as { target?: string[] } | undefined;
  const target = meta?.target?.join(", ");
  return target ? `A record with this ${target} already exists.` : "A unique constraint would be violated.";
}

export function appErrorHandler(error: FastifyError, _request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ZodError) {
    return reply.status(400).send({
      error: "ValidationError",
      message: "Validation failed",
      statusCode: 400,
      details: error.flatten(),
    });
  }

  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: error.error,
      message: error.message,
      statusCode: error.statusCode,
    });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return reply.status(409).send({
        error: "ConflictError",
        message: prismaUniqueMessage(error),
        statusCode: 409,
      });
    }
    if (error.code === "P2025") {
      return reply.status(404).send({
        error: "NotFoundError",
        message: "Record not found",
        statusCode: 404,
      });
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return reply.status(400).send({
      error: "ValidationError",
      message: "Invalid query or data for database operation",
      statusCode: 400,
    });
  }

  const statusCode = (error.statusCode && error.statusCode >= 400 ? error.statusCode : 500) as number;
  const dev = process.env.NODE_ENV !== "production";
  const body: Record<string, unknown> = {
    error: statusCode >= 500 ? "InternalServerError" : error.name,
    message: error.message || "Unexpected error",
    statusCode,
  };
  if (dev && statusCode >= 500 && (error as Error).stack) {
    body.stack = (error as Error).stack;
  }
  return reply.status(statusCode).send(body);
}
