import { DynamicModule, Module } from '@nestjs/common';
import { BufferedLoggerService } from './buffered-logger.service';

export interface BufferedLoggerModuleOptions {
  /** Label included in every log line. Defaults to 'Application'. */
  serviceName?: string;
  /** Maximum number of buffered entries before evicting the oldest. Defaults to 1000. */
  maxBufferSize?: number;
  /**
   * Optional function that returns the current request trace ID.
   * Defaults to () => '-'.
   */
  getTraceId?: () => string;
  /** Register the module globally so it can be injected across all modules. Defaults to false. */
  isGlobal?: boolean;
}

@Module({})
export class BufferedLoggerModule {
  static forRoot(options: BufferedLoggerModuleOptions = {}): DynamicModule {
    return {
      module: BufferedLoggerModule,
      global: options.isGlobal ?? false,
      providers: [
        { provide: 'BUFFERED_LOGGER_OPTIONS', useValue: options },
        BufferedLoggerService,
      ],
      exports: [BufferedLoggerService],
    };
  }
}
