import express from "express";
import * as userController from "./controller";
import { deleteUserController, resendVerificationController, updateUserProfileController } from "./controller";
import { PrismaClient } from "@prisma/client";
import { requireAdmin, requireAuth } from "../middleware/auth";

const userRouter = express.Router();
const prisma = new PrismaClient();

/**
 * Create user route i.e register
 * @name POST /api/user/register
 * req.body must contain all the filters:  username, email, password, phoneNumber
 * @return {user} - A user created with fields
 */ 
userRouter.post("/register", userController.userRegisterController);

/**
 * authenticate user route i.e login
 * @name POST /api/user/login
 * req.body must contain all the filters: email, password, role
 * @return {user} - A user logged in with fields
 */
userRouter.post("/login", userController.loginController);
userRouter.get("/me", requireAuth, userController.getCurrentUserController);

/**
 * authenticate admin route i.e login
 * @name POST /api/user/admin-login
 * req.body must contain all the filters: email, password, role
 * @return {user} - A user logged in with fields
 */
// userRouter.post("/admin-login", userController.adminLoginController);

/**
 * send reset otp to user route i.e forgot password
 * @name POST /api/user/forgot-password
 * req.body must contain all the filters: email
 * @return {otp} - A user password reset link
 */
userRouter.post(
  "/forgot-password",
  userController.userForgotPasswordController
);

/**
 * update user password route i.e reset password
 * @name PUT /api/user/reset-password
 * req.body must contain all the filters: password
 * @param / user-id, token from reset link
 * @return {password-reset-message} - An upadted user with new password
 */
// userRouter.put("/reset-password/:id/:token", userController.userUpdatePassword);

userRouter.post(
  "/verify-email-and-otp-password",
  userController.verifyEmailAndOTP
);

/**fe
 * update user password route i.e reset password
 * @name POST /api/user/reset-password
 * req.body must contain all the filters: password
 * @param /  otp from e-mail and new-PASSWORD
 * @return {password-reset-message} - An upadted user with new password
 */
userRouter.post("/update/password", userController.verifyEmailAndOTP);
userRouter.get('/users', requireAuth, requireAdmin, userController.getAllUsersController);
userRouter.patch("/profile/update", requireAuth, updateUserProfileController);
userRouter.patch("/:id", requireAuth, requireAdmin, userController.updateUserByIdController);
userRouter.post('/verify-email', userController.verifyEmailController);
userRouter.post('/resend-verification', resendVerificationController);
userRouter.delete('/usersof/:userId', requireAuth, requireAdmin, deleteUserController);



export default userRouter;
