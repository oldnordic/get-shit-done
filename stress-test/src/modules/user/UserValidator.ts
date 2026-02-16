import Joi from 'joi';
import { CreateUserDto, UpdateUserDto, ChangePasswordDto, LoginCredentials } from './User';

export const createUserSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required',
  }),
  password: Joi.string()
    .min(8)
    .pattern(/[a-z]/)
    .pattern(/[A-Z]/)
    .pattern(/[0-9]/)
    .pattern(/[^a-zA-Z0-9]/)
    .required()
    .messages({
      'string.min': 'Password must be at least 8 characters long',
      'string.pattern.base': 'Password must contain lowercase, uppercase, number, and special character',
      'any.required': 'Password is required',
    }),
  name: Joi.string().min(2).max(100).required().messages({
    'string.min': 'Name must be at least 2 characters',
    'string.max': 'Name must not exceed 100 characters',
    'any.required': 'Name is required',
  }),
  role: Joi.string().valid('admin', 'user', 'moderator').optional(),
});

export const updateUserSchema = Joi.object({
  name: Joi.string().min(2).max(100).optional(),
  avatar: Joi.string().uri().optional(),
  role: Joi.string().valid('admin', 'user', 'moderator').optional(),
  isActive: Joi.boolean().optional(),
});

export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required().messages({
    'any.required': 'Current password is required',
  }),
  newPassword: Joi.string()
    .min(8)
    .pattern(/[a-z]/)
    .pattern(/[A-Z]/)
    .pattern(/[0-9]/)
    .pattern(/[^a-zA-Z0-9]/)
    .required()
    .messages({
      'string.min': 'Password must be at least 8 characters long',
      'string.pattern.base': 'Password must contain lowercase, uppercase, number, and special character',
      'any.required': 'New password is required',
    }),
});

export const loginSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required',
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required',
  }),
});

export class UserValidator {
  static validateCreateUser(data: any): { error?: string; value?: CreateUserDto } {
    const { error, value } = createUserSchema.validate(data);
    if (error) {
      return { error: error.details[0].message };
    }
    return { value };
  }

  static validateUpdateUser(data: any): { error?: string; value?: UpdateUserDto } {
    const { error, value } = updateUserSchema.validate(data);
    if (error) {
      return { error: error.details[0].message };
    }
    return { value };
  }

  static validateChangePassword(data: any): { error?: string; value?: ChangePasswordDto } {
    const { error, value } = changePasswordSchema.validate(data);
    if (error) {
      return { error: error.details[0].message };
    }
    return { value };
  }

  static validateLogin(data: any): { error?: string; value?: LoginCredentials } {
    const { error, value } = loginSchema.validate(data);
    if (error) {
      return { error: error.details[0].message };
    }
    return { value };
  }

  static validateEmail(email: string): { valid: boolean; error?: string } {
    const { error } = Joi.string().email().validate(email);
    if (error) {
      return { valid: false, error: 'Invalid email format' };
    }
    return { valid: true };
  }
}
