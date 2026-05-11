/**
 * Log level constants matching standard logging levels.
 */
export enum LogLevel {
  DEBUG = 10,
  INFO = 20,
  WARNING = 30,
  ERROR = 40,
  CRITICAL = 50,
}

/**
 * Mapping of log level numbers to their string names.
 */
const LEVEL_NAMES: Record<number, string> = {
  [LogLevel.DEBUG]: 'DEBUG',
  [LogLevel.INFO]: 'INFO',
  [LogLevel.WARNING]: 'WARNING',
  [LogLevel.ERROR]: 'ERROR',
  [LogLevel.CRITICAL]: 'CRITICAL',
};

/**
 * Convert string level name to numeric value.
 */
function logLevelFromString(levelStr: string): LogLevel {
  const levelMap: Record<string, LogLevel> = {
    DEBUG: LogLevel.DEBUG,
    INFO: LogLevel.INFO,
    WARNING: LogLevel.WARNING,
    ERROR: LogLevel.ERROR,
    CRITICAL: LogLevel.CRITICAL,
  };
  return levelMap[levelStr.toUpperCase()] ?? LogLevel.WARNING;
}

/**
 * Get the name for a numeric log level.
 */
function getLogLevelName(level: LogLevel): string {
  return LEVEL_NAMES[level] ?? `Level ${level}`;
}

/**
 * Interface for buffered log entries.
 */
interface BufferedLogEntry {
  level: LogLevel;
  levelName: string;
  message: string;
  timestamp: string;
  traceId: string;
  context?: string;
}

/**
 * Interface for the BufferedLogger.
 */
export interface IBufferedLogger {
  debug(message: string, context?: string): void;
  info(message: string, context?: string): void;
  forceInfo(message: string, context?: string): void;
  warning(message: string, context?: string): void;
  warn(message: string, context?: string): void;
  error(message: string, context?: string): void;
  critical(message: string, context?: string): void;
  logException(exception: Error, context?: string): never;
  logExceptionSafe(exception: Error, context?: string): void;
  flushBuffer(): void;
  clearBuffer(): void;
  getBufferSize(): number;
  setContext(context: string): void;
}

/**
 * Configuration options for BufferedLogger.
 */
export interface BufferedLoggerConfig {
  /** Label included in every log line. Defaults to 'Application'. */
  serviceName?: string;
  /** Maximum number of entries to hold in the buffer before evicting the oldest. Defaults to 1000. */
  maxBufferSize?: number;
  /**
   * Optional function that returns the current request trace ID.
   * Defaults to () => '-'.
   * Wire this to your AsyncLocalStorage, OpenTelemetry span, etc.
   */
  getTraceId?: () => string;
}

/**
 * BufferedLogger — a logger that controls verbosity via the LOG_LEVEL environment
 * variable and buffers logs below the threshold. The full buffer is flushed to
 * stdout when an error or critical log is emitted, giving you complete context
 * around failures without paying ingest costs for successful requests.
 *
 * Usage:
 * ```typescript
 * const logger = BufferedLogger.create('PaymentService');
 *
 * logger.debug('Fetching account');   // buffered if LOG_LEVEL > DEBUG
 * logger.info('Account found');       // buffered if LOG_LEVEL > INFO
 * logger.error('Gateway timeout');    // always prints + flushes buffer
 * ```
 */
export class BufferedLogger implements IBufferedLogger {
  private readonly logLevel: LogLevel;
  private logBuffer: BufferedLogEntry[] = [];
  private readonly maxBufferSize: number;
  private readonly serviceName: string;
  private readonly resolveTraceId: () => string;
  private contextName: string;

  constructor(config: BufferedLoggerConfig = {}) {
    const logLevelStr = process.env.LOG_LEVEL || 'WARNING';
    this.logLevel = logLevelFromString(logLevelStr);
    this.maxBufferSize = config.maxBufferSize ?? 1000;
    this.serviceName = config.serviceName ?? 'Application';
    this.resolveTraceId = config.getTraceId ?? (() => '-');
    this.contextName = '';
  }

  /**
   * Factory method to create a new BufferedLogger instance.
   */
  static create(
    serviceNameOrConfig: string | BufferedLoggerConfig = 'Application',
    maxBufferSize?: number,
  ): IBufferedLogger {
    if (typeof serviceNameOrConfig === 'string') {
      return new BufferedLogger({
        serviceName: serviceNameOrConfig,
        maxBufferSize: maxBufferSize ?? 1000,
      });
    }
    return new BufferedLogger(serviceNameOrConfig);
  }

  /**
   * Get the current trace ID via the configured resolver.
   */
  private getTraceId(): string {
    try {
      return this.resolveTraceId() || '-';
    } catch {
      return '-';
    }
  }

  /**
   * Get current timestamp in ISO format.
   */
  private getTimestamp(): string {
    return new Date().toISOString();
  }

  /**
   * Check if a message at the given level should be printed immediately.
   */
  private shouldPrint(level: LogLevel): boolean {
    return level >= this.logLevel;
  }

  /**
   * Format a log message for output.
   */
  private formatMessage(
    levelName: string,
    message: string,
    timestamp: string,
    traceId: string,
    context?: string,
  ): string {
    const contextStr = context || this.contextName;
    const contextPart = contextStr ? `[${contextStr}]` : '';
    return `[${this.serviceName}] ${process.pid} - ${timestamp} [${traceId}] ${levelName}${contextPart} ${message}`;
  }

  /**
   * Internal logging method that either prints or buffers based on level.
   * Messages at or above the log level are printed immediately.
   * Messages below the log level are buffered.
   */
  private log(level: LogLevel, message: string, context?: string): void {
    const levelName = getLogLevelName(level);
    const timestamp = this.getTimestamp();
    const traceId = this.getTraceId();
    const formattedMessage = this.formatMessage(
      levelName,
      message,
      timestamp,
      traceId,
      context,
    );

    if (this.shouldPrint(level)) {
      console.log(formattedMessage);
    } else {
      this.addToBuffer({
        level,
        levelName,
        message,
        timestamp,
        traceId,
        context: context || this.contextName,
      });
    }
  }

  /**
   * Add a log entry to the buffer, evicting the oldest when full.
   */
  private addToBuffer(entry: BufferedLogEntry): void {
    if (this.logBuffer.length >= this.maxBufferSize) {
      this.logBuffer.shift();
    }
    this.logBuffer.push(entry);
  }

  /**
   * Set a context name included in all subsequent log messages.
   */
  setContext(context: string): void {
    this.contextName = context;
  }

  /** Log debug message. Buffered when LOG_LEVEL > DEBUG. */
  debug(message: string, context?: string): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  /** Log info message. Buffered when LOG_LEVEL > INFO. */
  info(message: string, context?: string): void {
    this.log(LogLevel.INFO, message, context);
  }

  /** Log info message. Always prints regardless of LOG_LEVEL. */
  forceInfo(message: string, context?: string): void {
    const timestamp = this.getTimestamp();
    const traceId = this.getTraceId();
    const formattedMessage = this.formatMessage(
      'INFO',
      message,
      timestamp,
      traceId,
      context,
    );
    console.log(formattedMessage);
  }

  /** Log warning message. */
  warning(message: string, context?: string): void {
    this.log(LogLevel.WARNING, message, context);
  }

  /** Alias for warning — compatibility with common logger interfaces. */
  warn(message: string, context?: string): void {
    this.warning(message, context);
  }

  /** Log error message. Always prints and flushes the buffer. */
  error(message: string, context?: string): void {
    this.log(LogLevel.ERROR, message, context);
    this.flushBuffer();
  }

  /** Log critical message. Always prints and flushes the buffer. */
  critical(message: string, context?: string): void {
    this.log(LogLevel.CRITICAL, message, context);
    this.flushBuffer();
  }

  /**
   * Log an exception with full stack trace, flush the buffer, then re-throw.
   * Use this as a single-line catch-and-rethrow pattern.
   */
  logException(exception: Error, context?: string): never {
    const timestamp = this.getTimestamp();
    const traceId = this.getTraceId();
    const contextStr = context ? ` ${context}` : '';

    console.error(
      this.formatMessage(
        'ERROR',
        `Exception occurred${contextStr}`,
        timestamp,
        traceId,
      ),
    );
    console.error(
      this.formatMessage('ERROR', exception.message, timestamp, traceId),
    );
    console.error('Stack trace:');
    console.error(exception.stack || 'No stack trace available');

    this.flushBuffer();

    throw exception;
  }

  /**
   * Log an exception with full stack trace and flush the buffer.
   * Does NOT re-throw — useful for caught exceptions that should not propagate.
   */
  logExceptionSafe(exception: Error, context?: string): void {
    const timestamp = this.getTimestamp();
    const traceId = this.getTraceId();
    const contextStr = context ? ` ${context}` : '';

    console.error(
      this.formatMessage(
        'ERROR',
        `Exception occurred${contextStr}`,
        timestamp,
        traceId,
      ),
    );
    console.error(
      this.formatMessage('ERROR', exception.message, timestamp, traceId),
    );
    console.error('Stack trace:');
    console.error(exception.stack || 'No stack trace available');

    this.flushBuffer();
  }

  /**
   * Print all buffered log entries to stdout and clear the buffer.
   */
  flushBuffer(): void {
    if (this.logBuffer.length > 0) {
      console.log('=== LOG BUFFER (what led to this point) ===');
      for (const entry of this.logBuffer) {
        const formattedMessage = this.formatMessage(
          entry.levelName,
          entry.message,
          entry.timestamp,
          entry.traceId,
          entry.context,
        );
        console.log(formattedMessage);
      }
      console.log('=== END LOG BUFFER ===');
      this.logBuffer = [];
    }
  }

  /**
   * Discard all buffered log entries without printing them.
   */
  clearBuffer(): void {
    this.logBuffer = [];
  }

  /**
   * Return the number of entries currently in the buffer.
   */
  getBufferSize(): number {
    return this.logBuffer.length;
  }
}

/**
 * Create a scoped logger that automatically includes context in all messages.
 * Useful for tracking logs through a specific operation or request.
 */
export function createScopedLogger(
  serviceName: string,
  operationContext: string,
  maxBufferSize: number = 1000,
  getTraceId?: () => string,
): IBufferedLogger {
  const logger = new BufferedLogger({ serviceName, maxBufferSize, getTraceId });
  logger.setContext(operationContext);
  return logger;
}

export default BufferedLogger;
