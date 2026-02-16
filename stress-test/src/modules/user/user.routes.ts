import { Router } from 'express';
import userController from './UserController';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.post('/register', userController.register.bind(userController));
router.post('/login', userController.login.bind(userController));
router.post('/logout', authenticate, userController.logout.bind(userController));
router.post('/logout-all', authenticate, userController.logoutAll.bind(userController));
router.post('/refresh', userController.refreshToken.bind(userController));

router.get('/profile', authenticate, userController.getProfile.bind(userController));
router.put('/profile', authenticate, userController.updateProfile.bind(userController));
router.post('/change-password', authenticate, userController.changePassword.bind(userController));
router.delete('/account', authenticate, userController.deleteAccount.bind(userController));

router.get('/users', authenticate, userController.getAllUsers.bind(userController));
router.get('/users/:userId', authenticate, userController.getUserById.bind(userController));

export default router;
