
import User from '../models/Signup.js';
import Agent from '../models/Agent.js';
import bcrypt from 'bcryptjs';
import jwt from "jsonwebtoken";

// =====================================
// LOGIN
// =====================================

export const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields required",
      });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Authentication configuration error",
      });
    }

    // Agent Login
    const agent = await Agent.findOne({
      email: username,
    });

    if (agent) {
      const isAgentMatch = await bcrypt.compare(
        password,
        agent.password
      );

      if (!isAgentMatch) {
        return res.status(401).json({
          success: false,
          message: "Invalid Password",
        });
      }

      if (agent.status === "Deactivated") {
        return res.status(403).json({
          success: false,
          message: "Account is deactivated",
        });
      }

      agent.lastLogin = new Date();
      await agent.save();

      const token = jwt.sign(
        {
          id: agent._id.toString(),
          role: "agent",
          email: agent.email,
        },
        process.env.JWT_SECRET
      );

      res.cookie("flipbook_token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite:
          process.env.NODE_ENV === "production"
            ? "none"
            : "lax",
        path: "/",
      });

      return res.status(200).json({
        success: true,
        role: "agent",
        message: "Agent Login Successful",
      });
    }

    const normalizedEmail = username.trim().toLowerCase();


    // Admin Login
    const user = await User.findOne({ username });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid Password",
      });
    }

    const token = jwt.sign(
      {
        id: user._id.toString(),
        username: user.username,
        role: user.role,
      },
      process.env.JWT_SECRET
    );

    res.cookie("flipbook_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite:
        process.env.NODE_ENV === "production"
          ? "none"
          : "lax",
      path: "/",
    });

    return res.status(200).json({
      success: true,
      role: user.role,
      message: "Login Successful",
      user: {
        id: user._id,
        username: user.username,
      },
    });

  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

// =====================================
// LOGOUT
// =====================================

export const logout = (req, res) => {
  res.clearCookie("flipbook_token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite:
      process.env.NODE_ENV === "production"
        ? "none"
        : "lax",
    path: "/",
  });

  return res.status(200).json({
    success: true,
    message: "Logout successful",
  });
};

// =====================================
// AGENT SIGNUP
// =====================================

export const agentsignup = async (req, res) => {
  try {
    const {
      agentname,
      email,
      password,
      confirmPassword,
    } = req.body;

    if (
      !agentname ||
      !email ||
      !password ||
      !confirmPassword
    ) {
      return res.status(400).json({
        message: "All fields required",
      });
    }

    const existingAgent =
      await Agent.findOne({ email });

    if (existingAgent) {
      return res.status(400).json({
        message: "Agent already exists",
      });
    }

    const hashedPassword =
      await bcrypt.hash(password, 10);

    await Agent.create({
      name: agentname,
      email,
      password: hashedPassword,
      confirmpassword: hashedPassword,
    });

    return res.status(201).json({
      success: true,
      message: "Agent Registered Successfully",
    });

  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

// =====================================
// GET AGENTS
// =====================================

export const getAgents = async (req, res) => {
  try {
    const agents = await Agent.find().select(
      "-password -confirmpassword"
    );

    res.status(200).json({
      success: true,
      agents,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

// =====================================
// UPDATE AGENT
// =====================================

export const agentupdate = async (req, res) => {
  try {
    const { id } = req.params;

    const existingAgent = await Agent.findById(id);

    if (!existingAgent) {
      return res.status(404).json({
        success: false,
        message: "Agent not found",
      });
    }

    const updateData = {};

    if (req.body.NewPassword) {
      const hashedPassword = await bcrypt.hash(
        req.body.NewPassword,
        10
      );

      updateData.password = hashedPassword;
    }

    if (req.body.status) {
      updateData.status = req.body.status;
    }

    const updatedAgent = await Agent.findByIdAndUpdate(
      id,
      updateData,
      { new: true }
    );

    res.status(200).json({
      success: true,
      message: "Agent updated successfully",
      data: updatedAgent,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================
// DELETE AGENT
// =====================================

export const deleteAgent = async (req, res) => {
  try {
    const { id } = req.params;

    const agent = await Agent.findById(id);

    if (!agent) {
      return res.status(404).json({
        success: false,
        message: "Agent not found",
      });
    }

    await Agent.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Agent deleted successfully",
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
