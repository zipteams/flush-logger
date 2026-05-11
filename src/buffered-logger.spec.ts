import { BufferedLogger, IBufferedLogger, LogLevel } from './buffered-logger';

// Helper to capture console output
function withLogLevel(level: string, fn: () => void): void {
  const original = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  try {
    fn();
  } finally {
    if (original === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = original;
    }
  }
}

describe('BufferedLogger', () => {
  let consoleSpy: jest.SpyInstance;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  describe('constructor & factory', () => {
    it('creates instance with default config', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        expect(logger).toBeInstanceOf(BufferedLogger);
        expect(logger.getBufferSize()).toBe(0);
      });
    });

    it('creates instance via static create() with string arg', () => {
      const logger = BufferedLogger.create('TestService');
      expect(logger).toBeDefined();
      expect(logger.getBufferSize()).toBe(0);
    });

    it('creates instance via static create() with config object', () => {
      const logger = BufferedLogger.create({ serviceName: 'Svc', maxBufferSize: 50 });
      expect(logger).toBeDefined();
    });
  });

  describe('buffer accumulation', () => {
    it('buffers debug logs when LOG_LEVEL is WARNING', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger({ serviceName: 'Test' });
        logger.debug('debug message');
        logger.info('info message');
        expect(logger.getBufferSize()).toBe(2);
        expect(consoleSpy).not.toHaveBeenCalled();
      });
    });

    it('buffers info logs when LOG_LEVEL is WARNING', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.info('some info');
        logger.info('another info');
        expect(logger.getBufferSize()).toBe(2);
      });
    });

    it('immediately prints debug when LOG_LEVEL is DEBUG', () => {
      withLogLevel('DEBUG', () => {
        const logger = new BufferedLogger();
        logger.debug('visible debug');
        expect(logger.getBufferSize()).toBe(0);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('immediately prints warning when LOG_LEVEL is WARNING', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.warning('a warning');
        expect(logger.getBufferSize()).toBe(0);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('error() triggers flushBuffer()', () => {
    it('prints buffered entries when error() is called', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.debug('step 1');
        logger.info('step 2');
        expect(logger.getBufferSize()).toBe(2);

        logger.error('something broke');

        // buffer should be cleared
        expect(logger.getBufferSize()).toBe(0);
        // console.log called for: the buffer header, 2 buffered entries, buffer footer, the error line itself
        expect(consoleSpy.mock.calls.length).toBeGreaterThanOrEqual(4);
      });
    });

    it('prints no buffer header when buffer is empty and error() is called', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.error('cold error');
        // only the error line itself
        expect(consoleSpy).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('critical() triggers flushBuffer()', () => {
    it('flushes buffer on critical()', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.debug('pre-step');
        logger.critical('system failure');
        expect(logger.getBufferSize()).toBe(0);
      });
    });
  });

  describe('success path: clearBuffer()', () => {
    it('clearBuffer() discards entries without printing', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.debug('d1');
        logger.info('i1');
        expect(logger.getBufferSize()).toBe(2);

        logger.clearBuffer();

        expect(logger.getBufferSize()).toBe(0);
        // nothing should have been printed
        expect(consoleSpy).not.toHaveBeenCalled();
      });
    });
  });

  describe('logException()', () => {
    it('flushes buffer and re-throws the exception', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.debug('before error');
        expect(logger.getBufferSize()).toBe(1);

        const err = new Error('test error');
        expect(() => logger.logException(err)).toThrow(err);
        expect(logger.getBufferSize()).toBe(0);
        expect(consoleErrorSpy).toHaveBeenCalled();
      });
    });

    it('re-throws the exact same error instance', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        const err = new Error('specific error');
        let caught: Error | undefined;
        try {
          logger.logException(err);
        } catch (e) {
          caught = e as Error;
        }
        expect(caught).toBe(err);
      });
    });
  });

  describe('logExceptionSafe()', () => {
    it('flushes buffer and does NOT re-throw', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.info('before safe exception');
        expect(logger.getBufferSize()).toBe(1);

        const err = new Error('safe error');
        expect(() => logger.logExceptionSafe(err)).not.toThrow();
        expect(logger.getBufferSize()).toBe(0);
        expect(consoleErrorSpy).toHaveBeenCalled();
      });
    });

    it('prints exception message and stack trace', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        const err = new Error('safe message');
        logger.logExceptionSafe(err);

        const allCalls = consoleErrorSpy.mock.calls.flat().join(' ');
        expect(allCalls).toContain('safe message');
        expect(allCalls).toContain('Stack trace');
      });
    });
  });

  describe('getTraceId option', () => {
    it('uses default trace ID of "-" when no getTraceId provided', () => {
      withLogLevel('ERROR', () => {
        const logger = new BufferedLogger({ serviceName: 'Svc' });
        logger.error('with default trace');
        const output = consoleSpy.mock.calls[0][0] as string;
        expect(output).toContain('[-]');
      });
    });

    it('calls getTraceId function and includes its return value in log output', () => {
      withLogLevel('ERROR', () => {
        const getTraceId = jest.fn().mockReturnValue('trace-abc-123');
        const logger = new BufferedLogger({ serviceName: 'Svc', getTraceId });
        logger.error('traced error');

        expect(getTraceId).toHaveBeenCalled();
        const output = consoleSpy.mock.calls[0][0] as string;
        expect(output).toContain('[trace-abc-123]');
      });
    });

    it('falls back to "-" when getTraceId throws', () => {
      withLogLevel('ERROR', () => {
        const getTraceId = jest.fn().mockImplementation(() => {
          throw new Error('storage not available');
        });
        const logger = new BufferedLogger({ serviceName: 'Svc', getTraceId });
        expect(() => logger.error('error with broken trace')).not.toThrow();
        const output = consoleSpy.mock.calls[0][0] as string;
        expect(output).toContain('[-]');
      });
    });
  });

  describe('maxBufferSize eviction', () => {
    it('evicts the oldest entry when buffer is full', () => {
      withLogLevel('WARNING', () => {
        const maxBufferSize = 3;
        const logger = new BufferedLogger({ maxBufferSize });

        logger.debug('entry-1');
        logger.debug('entry-2');
        logger.debug('entry-3');
        expect(logger.getBufferSize()).toBe(3);

        // Adding a 4th entry should evict entry-1
        logger.debug('entry-4');
        expect(logger.getBufferSize()).toBe(3);

        // Flush to inspect output
        logger.flushBuffer();

        const output = consoleSpy.mock.calls.map((c) => c[0] as string).join('\n');
        expect(output).not.toContain('entry-1');
        expect(output).toContain('entry-2');
        expect(output).toContain('entry-3');
        expect(output).toContain('entry-4');
      });
    });

    it('keeps buffer at maxBufferSize after many writes', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger({ maxBufferSize: 5 });
        for (let i = 0; i < 20; i++) {
          logger.debug(`entry-${i}`);
        }
        expect(logger.getBufferSize()).toBe(5);
      });
    });
  });

  describe('setContext()', () => {
    it('includes context name in buffered and flushed output', () => {
      withLogLevel('WARNING', () => {
        const logger = new BufferedLogger();
        logger.setContext('OrderProcessor');
        logger.debug('processing order');
        logger.error('order failed');

        const output = consoleSpy.mock.calls.map((c) => c[0] as string).join('\n');
        expect(output).toContain('[OrderProcessor]');
      });
    });
  });

  describe('forceInfo()', () => {
    it('always prints even when LOG_LEVEL is ERROR', () => {
      withLogLevel('ERROR', () => {
        const logger = new BufferedLogger();
        logger.forceInfo('forced message');
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(logger.getBufferSize()).toBe(0);
      });
    });
  });

  describe('warn() alias', () => {
    it('warn() behaves the same as warning()', () => {
      withLogLevel('DEBUG', () => {
        const logger = new BufferedLogger();
        logger.warn('a warn message');
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        const output = consoleSpy.mock.calls[0][0] as string;
        expect(output).toContain('WARNING');
      });
    });
  });

  describe('createScopedLogger', () => {
    it('is exported and creates a logger with context', () => {
      const { createScopedLogger } = require('./buffered-logger');
      withLogLevel('ERROR', () => {
        const logger: IBufferedLogger = createScopedLogger('MySvc', 'checkout-flow');
        logger.error('scoped error');
        const output = consoleSpy.mock.calls.map((c) => c[0] as string).join('\n');
        expect(output).toContain('[checkout-flow]');
        expect(output).toContain('MySvc');
      });
    });
  });
});
