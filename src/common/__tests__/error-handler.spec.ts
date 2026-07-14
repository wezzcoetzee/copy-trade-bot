import { ErrorHandler } from '../error-handler';

describe('ErrorHandler', () => {
  describe('extractMessage', () => {
    it('should_extract_message_from_error_instance', () => {
      const error = new Error('Something went wrong');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('Something went wrong');
    });

    it('should_return_string_error_as_is', () => {
      const error = 'String error message';

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('String error message');
    });

    it('should_convert_number_to_string', () => {
      const error = 404;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('404');
    });

    it('should_convert_boolean_to_string', () => {
      const error = false;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('false');
    });

    it('should_convert_null_to_string', () => {
      const error = null;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('null');
    });

    it('should_convert_undefined_to_string', () => {
      const error = undefined;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('undefined');
    });

    it('should_convert_object_to_string', () => {
      const error = { code: 500, message: 'Internal error' };

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('[object Object]');
    });

    it('should_handle_error_with_empty_message', () => {
      const error = new Error('');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('');
    });

    it('should_handle_custom_error_class', () => {
      class CustomError extends Error {
        constructor(message: string) {
          super(message);
          this.name = 'CustomError';
        }
      }

      const error = new CustomError('Custom error occurred');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('Custom error occurred');
    });

    it('should_handle_error_like_object', () => {
      const error = {
        message: 'Error-like object',
        name: 'CustomError',
      };

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('[object Object]');
    });

    it('should_handle_array', () => {
      const error = ['error1', 'error2'];

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('error1,error2');
    });

    it('should_handle_empty_string', () => {
      const error = '';

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('');
    });

    it('should_handle_zero', () => {
      const error = 0;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('0');
    });

    it('should_handle_negative_number', () => {
      const error = -1;

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('-1');
    });

    it('should_handle_function', () => {
      const error = function () {
        return 'error';
      };

      const result = ErrorHandler.extractMessage(error);

      expect(result).toContain('function');
    });

    it('should_handle_symbol', () => {
      const error = Symbol('error');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toContain('Symbol');
    });

    it('should_handle_error_with_newlines', () => {
      const error = new Error('Line 1\nLine 2\nLine 3');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('Line 1\nLine 2\nLine 3');
    });

    it('should_handle_error_with_special_characters', () => {
      const error = new Error('Error: $pecial ch@rs!');

      const result = ErrorHandler.extractMessage(error);

      expect(result).toBe('Error: $pecial ch@rs!');
    });
  });

  describe('formatContext', () => {
    it('should_format_context_with_error_message', () => {
      const context = 'Database connection';
      const error = new Error('Connection timeout');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Database connection: Connection timeout');
    });

    it('should_format_context_with_string_error', () => {
      const context = 'API request';
      const error = 'Network error';

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('API request: Network error');
    });

    it('should_format_context_with_number_error', () => {
      const context = 'Status code';
      const error = 500;

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Status code: 500');
    });

    it('should_format_context_with_null_error', () => {
      const context = 'Validation';
      const error = null;

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Validation: null');
    });

    it('should_format_context_with_undefined_error', () => {
      const context = 'Missing value';
      const error = undefined;

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Missing value: undefined');
    });

    it('should_format_context_with_empty_string_error', () => {
      const context = 'Empty error';
      const error = '';

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Empty error: ');
    });

    it('should_format_context_with_empty_context', () => {
      const context = '';
      const error = new Error('Test error');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe(': Test error');
    });

    it('should_format_context_with_object_error', () => {
      const context = 'Object error';
      const error = { code: 'ERR_001', details: 'Failed' };

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Object error: [object Object]');
    });

    it('should_handle_context_with_special_characters', () => {
      const context = 'Failed to copy trade: BTC/USD';
      const error = new Error('Insufficient margin');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Failed to copy trade: BTC/USD: Insufficient margin');
    });

    it('should_handle_multiline_error_message', () => {
      const context = 'Trade execution';
      const error = new Error('Line 1\nLine 2\nLine 3');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Trade execution: Line 1\nLine 2\nLine 3');
    });

    it('should_handle_custom_error', () => {
      class ValidationError extends Error {
        constructor(message: string) {
          super(message);
          this.name = 'ValidationError';
        }
      }

      const context = 'Input validation';
      const error = new ValidationError('Invalid size');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe('Input validation: Invalid size');
    });

    it('should_handle_very_long_context_and_error', () => {
      const context = 'A'.repeat(100);
      const error = new Error('B'.repeat(100));

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toHaveLength(202);
      expect(result).toBe(`${'A'.repeat(100)}: ${'B'.repeat(100)}`);
    });

    it('should_preserve_error_formatting', () => {
      const context = 'API Error';
      const error = new Error('{"code": 500, "message": "Internal error"}');

      const result = ErrorHandler.formatContext(context, error);

      expect(result).toBe(
        'API Error: {"code": 500, "message": "Internal error"}',
      );
    });
  });
});
