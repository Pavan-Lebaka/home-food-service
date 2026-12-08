import { timingSafeEqual, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

class AuthService {
  /**
   * Authenticate the configured kitchen owner
   * @param {string} email 
   * @param {string} password 
   */
  async loginAdmin(email, password) {
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const digest = value => createHash('sha256').update(value).digest();
    if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD && cleanEmail === env.ADMIN_EMAIL &&
        typeof password === 'string' && timingSafeEqual(digest(password), digest(env.ADMIN_PASSWORD))) {
      const user = { id: 'admin_primary_001', email: cleanEmail, name: 'Kitchen Owner', role: 'superadmin', isAdmin: true };
      return { user, token: this.generateToken(user), expiresIn: env.JWT_EXPIRES_IN };
    }

    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      'Invalid email or password. Please check your admin credentials.'
    );
  }

  /**
   * Issue JWT token using cryptographically secure HEX secret key
   */
  generateToken(payload) {
    return jwt.sign(payload, env.HEX_SECRET_KEY, {
      expiresIn: env.JWT_EXPIRES_IN
    });
  }

  /**
   * Verify token and return user payload
   */
  verifyToken(token) {
    try {
      return jwt.verify(token, env.HEX_SECRET_KEY);
    } catch (err) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid or expired token.');
    }
  }
}

export const authService = new AuthService();
