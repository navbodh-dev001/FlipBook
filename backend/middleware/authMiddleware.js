
import jwt from "jsonwebtoken";
import User from "../models/Signup.js";
import Agent from "../models/Agent.js";

// =====================================
// AUTHENTICATION MIDDLEWARE
// =====================================

export const protect = async (req, res, next) => {
  try {
    const token = req.cookies?.flipbook_token;

if (!token) {
  return res.status(401).json({
    success: false,
    message: "Access denied. Please login first.",
  });
}

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Authentication configuration error",
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    // Agent verification
    if (decoded.role === "agent") {
      const agent = await Agent.findById(decoded.id).select(
        "_id email status"
      );

      if (!agent || agent.status === "Deactivated") {
        return res.status(401).json({
          success: false,
          message: "Agent account is unavailable.",
        });
      }

      req.user = {
        id: agent._id.toString(),
        role: "agent",
        email: agent.email,
      };

      return next();
    }

    // Admin verification
    const user = await User.findById(decoded.id).select(
      "_id username role"
    );

    if (!user || user.role !== "admin" || decoded.role !== "admin") {
      return res.status(401).json({
        success: false,
        message: "User authentication failed.",
      });
    }

    req.user = {
      id: user._id.toString(),
      username: user.username,
      role: user.role,
    };

    next();

  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    console.error("Authentication error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Authentication failed.",
    });
  }
};

// =====================================
// ROLE AUTHORIZATION MIDDLEWARE
// =====================================

export const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Please login first.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission.",
      });
    }

    next();
  };
};
