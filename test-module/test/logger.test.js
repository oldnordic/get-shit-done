/**
 * Logger Module Tests
 *
 * Comprehensive tests for the Logger module
 */

const { Logger, LogLevel } = require('../logger');
const fs = require('fs');
const os = require('os');
const path = require('path');

describe('Logger', () => {
  let logger;
  let logFile;
  let tmpDir;

  beforeEach(() => {
    // Create temp file for logging
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-logger-'));
    logFile = path.join(tmpDir, 'test.log');
    logger = new Logger({ file: true, logFile });
  });

  afterEach(() => {
    // Clean up temp directory
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('Constructor', () => {
    test('should create logger with default options', () => {
      const defaultLogger = new Logger();

      expect(defaultLogger.level).toBe(LogLevel.INFO);
      expect(defaultLogger.console).toBe(true);
      expect(defaultLogger.file).toBe(false);
    });

    test('should create logger with custom options', () => {
      const customLogger = new Logger({
        level: LogLevel.DEBUG,
        console: false,
        file: true,
        logFile: '/tmp/test.log'
      });

      expect(customLogger.level).toBe(LogLevel.DEBUG);
      expect(customLogger.console).toBe(false);
      expect(customLogger.file).toBe(true);
      expect(customLogger.logFile).toBe('/tmp/test.log');
    });

    test('should initialize level priority map', () => {
      expect(logger.levelPriority[LogLevel.DEBUG]).toBe(0);
      expect(logger.levelPriority[LogLevel.INFO]).toBe(1);
      expect(logger.levelPriority[LogLevel.WARN]).toBe(2);
      expect(logger.levelPriority[LogLevel.ERROR]).toBe(3);
      expect(logger.levelPriority[LogLevel.FATAL]).toBe(4);
    });
  });

  describe('_shouldLog', () => {
    test('should return true for same level', () => {
      logger.level = LogLevel.INFO;
      expect(logger._shouldLog(LogLevel.INFO)).toBe(true);
    });

    test('should return true for higher priority level', () => {
      logger.level = LogLevel.INFO;
      expect(logger._shouldLog(LogLevel.ERROR)).toBe(true);
    });

    test('should return false for lower priority level', () => {
      logger.level = LogLevel.ERROR;
      expect(logger._shouldLog(LogLevel.INFO)).toBe(false);
    });
  });

  describe('_format', () => {
    test('should format log entry with message', () => {
      const formatted = logger._format(LogLevel.INFO, 'Test message');

      expect(formatted).toMatch(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\]/); // ISO timestamp
      expect(formatted).toContain('[INFO]');
      expect(formatted).toContain('Test message');
    });

    test('should format log entry with metadata', () => {
      const formatted = logger._format(LogLevel.INFO, 'Test message', { key: 'value' });

      expect(formatted).toContain('Test message');
      expect(formatted).toContain('{"key":"value"}');
    });

    test('should handle empty metadata', () => {
      const formatted = logger._format(LogLevel.INFO, 'Test message', {});

      expect(formatted).toContain('Test message');
      // Should not have extra space for empty metadata
    });
  });

  describe('log levels', () => {
    test('should log debug message', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      logger.level = LogLevel.DEBUG;

      logger.debug('Debug message');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should log info message', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();

      logger.info('Info message');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should log warning message', () => {
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      logger.warn('Warning message');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should log error message', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      logger.error('Error message');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should log fatal message', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      logger.fatal('Fatal message');

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('level filtering', () => {
    test('should not log below current level', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      logger.level = LogLevel.ERROR;

      logger.debug('Debug');
      logger.info('Info');
      logger.warn('Warn');

      expect(consoleSpy).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    test('should log at and above current level', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      logger.level = LogLevel.ERROR;

      logger.error('Error');
      logger.fatal('Fatal');

      expect(consoleSpy).toHaveBeenCalledTimes(2);
      consoleSpy.mockRestore();
    });
  });

  describe('file logging', () => {
    test('should write to file when enabled', () => {
      logger.info('File log message');

      const content = fs.readFileSync(logFile, 'utf8');

      expect(content).toContain('File log message');
      expect(content).toContain('[INFO]');
    });

    test('should append to file', () => {
      logger.info('First message');
      logger.info('Second message');

      const content = fs.readFileSync(logFile, 'utf8');

      expect(content).toContain('First message');
      expect(content).toContain('Second message');
    });

    test('should include metadata in file log', () => {
      logger.info('Message with metadata', { userId: '123', action: 'login' });

      const content = fs.readFileSync(logFile, 'utf8');

      expect(content).toContain('Message with metadata');
      expect(content).toContain('userId');
    });
  });

  describe('console logging', () => {
    test('should use correct console methods for each level', () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation();
      const infoSpy = jest.spyOn(console, 'info').mockImplementation();
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(console, 'error').mockImplementation();

      logger.level = LogLevel.DEBUG;

      logger.debug('Debug');
      logger.info('Info');
      logger.warn('Warn');
      logger.error('Error');
      logger.fatal('Fatal');

      expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('[DEBUG]'));
      expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('[INFO]'));
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[WARN]'));
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[ERROR]'));
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[FATAL]'));

      logSpy.mockRestore();
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe('setLevel', () => {
    test('should set valid log level', () => {
      logger.setLevel(LogLevel.ERROR);

      expect(logger.level).toBe(LogLevel.ERROR);
    });

    test('should throw error for invalid level', () => {
      expect(() => logger.setLevel('INVALID')).toThrow('Invalid log level');
    });
  });

  describe('child logger', () => {
    test('should create child with bound context', () => {
      const child = logger.child({ requestId: 'abc-123', userId: 'user1' });

      expect(child).toBeDefined();
      expect(typeof child.info).toBe('function');
      expect(typeof child.error).toBe('function');
    });

    test('should include parent context in child logs', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const child = logger.child({ requestId: 'abc-123' });

      child.info('Child message', { extra: 'data' });

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Child message'));

      // Verify context is merged
      const callArgs = consoleSpy.mock.calls[0][0];
      expect(callArgs).toContain('requestId');

      consoleSpy.mockRestore();
    });

    test('should merge child metadata with bound context', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const child = logger.child({ service: 'test-service' });

      child.info('Message', { action: 'test' });

      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });
  });

  describe('log method', () => {
    test('should not log when level is too low', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      logger.level = LogLevel.ERROR;

      logger.log(LogLevel.INFO, 'Should not log');

      expect(consoleSpy).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    test('should log when level is high enough', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      logger.level = LogLevel.WARN;

      logger.log(LogLevel.ERROR, 'Should log');

      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });
  });

  describe('LogLevel enum', () => {
    test('should have all log levels', () => {
      expect(LogLevel.DEBUG).toBe('DEBUG');
      expect(LogLevel.INFO).toBe('INFO');
      expect(LogLevel.WARN).toBe('WARN');
      expect(LogLevel.ERROR).toBe('ERROR');
      expect(LogLevel.FATAL).toBe('FATAL');
    });
  });

  describe('default logger export', () => {
    test('should export default logger instance', () => {
      const defaultLogger = require('../logger');

      expect(typeof defaultLogger.info).toBe('function');
      expect(typeof defaultLogger.error).toBe('function');
    });

    test('should export Logger class', () => {
      const { Logger } = require('../logger');

      expect(Logger).toBeDefined();
      expect(typeof Logger).toBe('function');
    });

    test('should export LogLevel enum', () => {
      const { LogLevel } = require('../logger');

      expect(LogLevel).toBeDefined();
      expect(LogLevel.INFO).toBe('INFO');
    });
  });
});
