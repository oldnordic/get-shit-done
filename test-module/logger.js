/**
 * Logger Module
 *
 * Provides structured logging with multiple levels
 *
 * @module logger
 */

const fs = require('fs');
const path = require('path');

/**
 * Log levels enum
 */
const LogLevel = {
  DEBUG: 'DEBUG',
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
  FATAL: 'FATAL'
};

/**
 * Logger class
 * @class
 */
class Logger {
  /**
   * Create a Logger instance
   * @param {Object} options - Logger options
   * @param {string} options.level - Minimum log level
   * @param {boolean} options.console - Enable console output
   * @param {boolean} options.file - Enable file output
   * @param {string} options.logFile - Path to log file
   */
  constructor(options = {}) {
    this.level = options.level || LogLevel.INFO;
    this.console = options.console !== false;
    this.file = options.file || false;
    this.logFile = options.logFile || path.join(process.cwd(), 'app.log');

    this.levelPriority = {
      [LogLevel.DEBUG]: 0,
      [LogLevel.INFO]: 1,
      [LogLevel.WARN]: 2,
      [LogLevel.ERROR]: 3,
      [LogLevel.FATAL]: 4
    };
  }

  /**
   * Check if a level should be logged
   * @param {string} level - Log level to check
   * @returns {boolean} True if should log
   * @private
   */
  _shouldLog(level) {
    return this.levelPriority[level] >= this.levelPriority[this.level];
  }

  /**
   * Format log entry
   * @param {string} level - Log level
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   * @returns {string} Formatted log entry
   * @private
   */
  _format(level, message, meta = {}) {
    const timestamp = new Date().toISOString();
    const metaStr = Object.keys(meta).length > 0 ? JSON.stringify(meta) : '';
    return `[${timestamp}] [${level}] ${message} ${metaStr}`;
  }

  /**
   * Write log to console
   * @param {string} level - Log level
   * @param {string} formatted - Formatted log entry
   * @private
   */
  _writeConsole(level, formatted) {
    const consoleMethod = {
      [LogLevel.DEBUG]: 'log',
      [LogLevel.INFO]: 'info',
      [LogLevel.WARN]: 'warn',
      [LogLevel.ERROR]: 'error',
      [LogLevel.FATAL]: 'error'
    }[level] || 'log';

    console[consoleMethod](formatted);
  }

  /**
   * Write log to file
   * @param {string} formatted - Formatted log entry
   * @private
   */
  _writeFile(formatted) {
    try {
      fs.appendFileSync(this.logFile, formatted + '\n');
    } catch (error) {
      console.error('Failed to write to log file:', error.message);
    }
  }

  /**
   * Log a message
   * @param {string} level - Log level
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  log(level, message, meta = {}) {
    if (!this._shouldLog(level)) {
      return;
    }

    const formatted = this._format(level, message, meta);

    if (this.console) {
      this._writeConsole(level, formatted);
    }

    if (this.file) {
      this._writeFile(formatted);
    }
  }

  /**
   * Log debug message
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  debug(message, meta) {
    this.log(LogLevel.DEBUG, message, meta);
  }

  /**
   * Log info message
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  info(message, meta) {
    this.log(LogLevel.INFO, message, meta);
  }

  /**
   * Log warning message
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  warn(message, meta) {
    this.log(LogLevel.WARN, message, meta);
  }

  /**
   * Log error message
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  error(message, meta) {
    this.log(LogLevel.ERROR, message, meta);
  }

  /**
   * Log fatal message
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  fatal(message, meta) {
    this.log(LogLevel.FATAL, message, meta);
  }

  /**
   * Set log level
   * @param {string} level - New log level
   */
  setLevel(level) {
    if (this.levelPriority[level] !== undefined) {
      this.level = level;
    } else {
      throw new Error(`Invalid log level: ${level}`);
    }
  }

  /**
   * Create a child logger with additional context
   * @param {Object} context - Additional context for all logs
   * @returns {Object} Child logger with bound context
   */
  child(context) {
    const self = this;
    return {
      debug: (message, meta) => self.debug(message, { ...context, ...meta }),
      info: (message, meta) => self.info(message, { ...context, ...meta }),
      warn: (message, meta) => self.warn(message, { ...context, ...meta }),
      error: (message, meta) => self.error(message, { ...context, ...meta }),
      fatal: (message, meta) => self.fatal(message, { ...context, ...meta })
    };
  }
}

// Default logger instance
const defaultLogger = new Logger();

// Export convenience functions that use default logger
module.exports = defaultLogger;
module.exports.Logger = Logger;
module.exports.LogLevel = LogLevel;
