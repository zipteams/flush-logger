import { Injectable, Scope, Inject, Optional } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { BufferedLogger, IBufferedLogger } from '../buffered-logger';
import { BufferedLoggerModuleOptions } from './buffered-logger.module';

@Injectable({ scope: Scope.REQUEST })
export class BufferedLoggerService implements IBufferedLogger {
  private readonly logger: IBufferedLogger;

  constructor(
    @Optional()
    @Inject('BUFFERED_LOGGER_OPTIONS')
    private readonly options: BufferedLoggerModuleOptions = {},
    @Inject(REQUEST) private readonly request: any,
  ) {
    this.logger = new BufferedLogger({
      serviceName: options.serviceName ?? 'Application',
      maxBufferSize: options.maxBufferSize ?? 1000,
      getTraceId: options.getTraceId,
    });
  }

  debug(message: string, context?: string): void {
    this.logger.debug(message, context);
  }

  info(message: string, context?: string): void {
    this.logger.info(message, context);
  }

  forceInfo(message: string, context?: string): void {
    this.logger.forceInfo(message, context);
  }

  warning(message: string, context?: string): void {
    this.logger.warning(message, context);
  }

  warn(message: string, context?: string): void {
    this.logger.warn(message, context);
  }

  error(message: string, context?: string): void {
    this.logger.error(message, context);
  }

  critical(message: string, context?: string): void {
    this.logger.critical(message, context);
  }

  logException(exception: Error, context?: string): never {
    return this.logger.logException(exception, context);
  }

  logExceptionSafe(exception: Error, context?: string): void {
    this.logger.logExceptionSafe(exception, context);
  }

  flushBuffer(): void {
    this.logger.flushBuffer();
  }

  clearBuffer(): void {
    this.logger.clearBuffer();
  }

  getBufferSize(): number {
    return this.logger.getBufferSize();
  }

  setContext(context: string): void {
    this.logger.setContext(context);
  }
}
