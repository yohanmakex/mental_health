const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { body, validationResult } = require('express-validator');
require('dotenv').config();

const app = express();

// Enhanced Middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:"],
        },
    },
}));

app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Enhanced Rate limiting
const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 900000, // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
    message: { error: 'Too many requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api/', limiter);

// Chat-specific rate limiting
const chatLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 20,
    message: { error: 'Too many chat messages, please slow down.' }
});

// Database connection with better error handling
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/mindcare', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected successfully'))
.catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
});

// Enhanced Schemas
const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['student', 'counselor', 'admin'], default: 'student' },
    studentId: { type: String, sparse: true, unique: true },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
    lastActive: { type: Date, default: Date.now },
    profile: {
        year: String,
        department: String,
        interests: [String]
    }
});

const appointmentSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    studentId: String,
    preferredDate: { type: Date, required: true },
    preferredTime: { type: String, required: true },
    sessionType: { 
        type: String, 
        required: true, 
        enum: ['individual', 'group', 'crisis', 'follow-up'] 
    },
    concerns: { type: String, maxlength: 1000 },
    contactMethod: { 
        type: String, 
        required: true, 
        enum: ['email', 'phone', 'campus-message'] 
    },
    contactInfo: { type: String, required: true },
    status: { 
        type: String, 
        default: 'pending', 
        enum: ['pending', 'confirmed', 'cancelled', 'completed', 'no-show'] 
    },
    counselorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    counselorNotes: String,
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const chatSessionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    sessionId: { type: String, required: true, unique: true },
    messages: [{
        content: { type: String, required: true, maxlength: 2000 },
        sender: { type: String, required: true, enum: ['user', 'bot'] },
        timestamp: { type: Date, default: Date.now },
        sentiment: { type: String, enum: ['positive', 'neutral', 'negative', 'crisis'] },
        topics: [String]
    }],
    riskLevel: { 
        type: String, 
        enum: ['low', 'medium', 'high', 'crisis'], 
        default: 'low' 
    },
    flagged: { type: Boolean, default: false },
    flaggedReason: String,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const forumPostSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    content: { type: String, required: true, maxlength: 2000 },
    title: { type: String, maxlength: 200 },
    category: { 
        type: String, 
        default: 'general',
        enum: ['general', 'academic-stress', 'social-support', 'mental-health', 'success-stories']
    },
    isAnonymous: { type: Boolean, default: true },
    status: { 
        type: String, 
        default: 'pending', 
        enum: ['pending', 'approved', 'rejected', 'flagged'] 
    },
    responses: [{
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        content: { type: String, required: true, maxlength: 1000 },
        isAnonymous: { type: Boolean, default: true },
        timestamp: { type: Date, default: Date.now },
        likes: { type: Number, default: 0 }
    }],
    likes: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
    tags: [String],
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const emergencyContactSchema = new mongoose.Schema({
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    website: String,
    description: String,
    availability: String,
    region: { type: String, default: 'global' },
    type: { 
        type: String, 
        enum: ['crisis', 'general', 'campus', 'national'], 
        default: 'general' 
    },
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 }
});

// Models
const User = mongoose.model('User', userSchema);
const Appointment = mongoose.model('Appointment', appointmentSchema);
const ChatSession = mongoose.model('ChatSession', chatSessionSchema);
const ForumPost = mongoose.model('ForumPost', forumPostSchema);
const EmergencyContact = mongoose.model('EmergencyContact', emergencyContactSchema);

// Fixed Email configuration
let transporter;
if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    transporter = nodemailer.createTransport({
        service: process.env.EMAIL_SERVICE || 'gmail',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        },
        secure: true,
        port: 465
    });
    
    // Verify transporter configuration
    transporter.verify((error, success) => {
        if (error) {
            console.error('Email transporter verification failed:', error);
        } else {
            console.log('Email server is ready to send messages');
        }
    });
}

// Utility functions
const generateSessionId = () => {
    return `session_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
};

const analyzeRiskLevel = (messages) => {
    const recentMessages = messages.slice(-5).map(m => m.content.toLowerCase());
    const combinedText = recentMessages.join(' ');
    
    const crisisKeywords = [
        'suicide', 'kill myself', 'end it all', 'want to die', 'no point living',
        'better off dead', 'suicide plan', 'take my life', 'not worth living'
    ];
    const highRiskKeywords = [
        'hopeless', 'trapped', 'burden', 'worthless', 'cant go on',
        'give up', 'no way out', 'everything is dark', 'cant take it anymore'
    ];
    const mediumRiskKeywords = [
        'depressed', 'anxious', 'overwhelmed', 'stressed', 'alone',
        'sad', 'worried', 'scared', 'confused', 'lost'
    ];
    
    if (crisisKeywords.some(keyword => combinedText.includes(keyword))) {
        return 'crisis';
    } else if (highRiskKeywords.some(keyword => combinedText.includes(keyword))) {
        return 'high';
    } else if (mediumRiskKeywords.some(keyword => combinedText.includes(keyword))) {
        return 'medium';
    }
    return 'low';
};

const generateChatResponse = (message, riskLevel, previousMessages = []) => {
    const lowerMessage = message.toLowerCase();
    
    const responses = {
        crisis: [
            "I'm very concerned about what you're sharing. Please reach out for immediate help: National Suicide Prevention Lifeline (988) or go to your nearest emergency room. You can also book an urgent counseling session. You matter and help is available.",
            "Your safety is my primary concern right now. Please contact emergency services (112) or call KIRAN Mental Health Helpline (1800-599-0019) immediately. You don't have to face this alone.",
            "What you're feeling is temporary, but suicide is permanent. Please call 988 or visit your nearest emergency room. There are people who want to help you through this."
        ],
        high: [
            "I can hear that you're really struggling right now. These feelings are overwhelming, but they can improve with proper support. Please consider reaching out to a counselor today.",
            "It sounds like you're going through an incredibly difficult time. You don't have to carry this burden alone. Would you like help finding professional support?"
        ],
        anxiety: [
            "I understand anxiety can be overwhelming. Try the 4-7-8 breathing technique: breathe in for 4 counts, hold for 7, exhale for 8. Would you like to try this together?",
            "Anxiety is very common among students. Some helpful strategies include grounding techniques, regular exercise, and talking to someone you trust. What situation is making you feel anxious?",
            "When anxiety hits, try the 5-4-3-2-1 grounding technique: Notice 5 things you can see, 4 you can touch, 3 you can hear, 2 you can smell, and 1 you can taste."
        ],
        stressed: [
            "Stress is a normal response to challenging situations. Let's break down what's causing your stress. Is it academic pressure, personal issues, or something else?",
            "Managing stress is a skill we can develop. Consider prioritizing tasks, taking regular breaks, and ensuring you get enough sleep. What's your biggest stressor right now?",
            "It sounds like you have a lot on your plate. Sometimes writing down everything you need to do can help make it feel more manageable. Have you tried making a priority list?"
        ],
        depressed: [
            "I'm concerned about how you're feeling. Depression is serious and very treatable. Have you considered speaking with a counselor? In the meantime, try to maintain a routine and connect with supportive people.",
            "Feelings of sadness or hopelessness are signals that you need support. Please consider booking a counseling session. You don't have to go through this alone.",
            "Depression can make everything feel hopeless, but treatment really works. Small steps like getting sunlight, gentle exercise, or calling a friend can help while you seek professional support."
        ],
        lonely: [
            "Feeling lonely, especially in college, is more common than you might think. Consider joining clubs, study groups, or campus activities. Have you tried reaching out to classmates or using our peer support forum?",
            "Loneliness can be really painful. Building connections takes time, but small steps help. Try smiling at classmates, asking study questions, or attending campus events.",
            "Many students feel this way, especially when starting college or during stressful periods. Even small social interactions can help - try saying hello to people in your classes or dorm."
        ],
        sleep: [
            "Sleep problems can significantly impact your mental health and academic performance. Try maintaining a consistent sleep schedule, avoiding screens before bed, and creating a relaxing bedtime routine. How many hours of sleep are you getting?",
            "Good sleep hygiene is crucial for mental wellbeing. Consider limiting caffeine after 2 PM, keeping your room cool and dark, and avoiding heavy meals before bed. Are you having trouble falling asleep or staying asleep?"
        ],
        academic: [
            "Academic pressure is real and can feel overwhelming. Remember that your worth isn't determined by your grades. Have you tried breaking large tasks into smaller, manageable steps?",
            "It's normal to feel stressed about academics, but there are strategies that can help. Time management, study groups, and using campus resources like tutoring can make a big difference."
        ],
        default: [
            "Thank you for sharing that with me. Can you tell me more about what you're experiencing?",
            "I'm here to listen and support you. What would be most helpful for you right now?",
            "It sounds like you're going through something difficult. Would you like to talk about coping strategies or resources that might help?",
            "I appreciate you opening up. Sometimes just talking about what we're going through can be the first step toward feeling better."
        ]
    };

    if (riskLevel === 'crisis' || riskLevel === 'high') {
        return responses[riskLevel][Math.floor(Math.random() * responses[riskLevel].length)];
    }

    let category = 'default';
    if (lowerMessage.includes('anxious') || lowerMessage.includes('anxiety') || lowerMessage.includes('worried') || lowerMessage.includes('panic')) {
        category = 'anxiety';
    } else if (lowerMessage.includes('stress') || lowerMessage.includes('overwhelmed') || lowerMessage.includes('pressure')) {
        category = 'stressed';
    } else if (lowerMessage.includes('sad') || lowerMessage.includes('depressed') || lowerMessage.includes('hopeless') || lowerMessage.includes('empty')) {
        category = 'depressed';
    } else if (lowerMessage.includes('lonely') || lowerMessage.includes('isolated') || lowerMessage.includes('friends') || lowerMessage.includes('alone')) {
        category = 'lonely';
    } else if (lowerMessage.includes('sleep') || lowerMessage.includes('tired') || lowerMessage.includes('insomnia') || lowerMessage.includes('exhausted')) {
        category = 'sleep';
    } else if (lowerMessage.includes('study') || lowerMessage.includes('exam') || lowerMessage.includes('grade') || lowerMessage.includes('assignment')) {
        category = 'academic';
    }

    const categoryResponses = responses[category];
    return categoryResponses[Math.floor(Math.random() * categoryResponses.length)];
};

// Enhanced Authentication middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret', (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid token' });
        }
        req.user = user;
        next();
    });
};

// Routes

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        version: process.env.npm_package_version || '1.0.0'
    });
});

// User registration
app.post('/api/auth/register', [
    body('name').trim().isLength({ min: 2 }).escape(),
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
    body('role').optional().isIn(['student', 'counselor'])
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { name, email, password, role = 'student', studentId } = req.body;

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({ error: 'User already exists' });
        }

        // Hash password
        const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
        const passwordHash = await bcrypt.hash(password, saltRounds);

        // Create user
        const user = new User({
            name,
            email,
            passwordHash,
            role,
            studentId: role === 'student' ? studentId : undefined
        });

        await user.save();

        // Generate JWT token
        const token = jwt.sign(
            { userId: user._id, email: user.email, role: user.role },
            process.env.JWT_SECRET || 'fallback-secret',
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        res.status(201).json({
            message: 'User registered successfully',
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// User login
app.post('/api/auth/login', [
    body('email').isEmail().normalizeEmail(),
    body('password').exists()
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { email, password } = req.body;

        // Find user
        const user = await User.findOne({ email, isActive: true });
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Check password
        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordValid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Update last active
        user.lastActive = new Date();
        await user.save();

        // Generate JWT token
        const token = jwt.sign(
            { userId: user._id, email: user.email, role: user.role },
            process.env.JWT_SECRET || 'fallback-secret',
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        res.json({
            message: 'Login successful',
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Chat endpoints - Fixed rate limiter application
app.post('/api/chat/message', chatLimiter, async (req, res) => {
    try {
        const { message, sessionId } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (message.length > 2000) {
            return res.status(400).json({ error: 'Message too long (max 2000 characters)' });
        }

        const currentSessionId = sessionId || generateSessionId();
        
        // Find or create chat session
        let chatSession = await ChatSession.findOne({ sessionId: currentSessionId });
        if (!chatSession) {
            chatSession = new ChatSession({ sessionId: currentSessionId, messages: [] });
        }

        // Add user message
        chatSession.messages.push({
            content: message.trim(),
            sender: 'user'
        });

        // Analyze risk level
        const riskLevel = analyzeRiskLevel(chatSession.messages);
        chatSession.riskLevel = riskLevel;
        
        // Flag high-risk sessions
        if (riskLevel === 'crisis' || riskLevel === 'high') {
            chatSession.flagged = true;
            chatSession.flaggedReason = `Auto-flagged due to ${riskLevel} risk level`;
            
            // Log crisis alert for monitoring
            console.log(`CRISIS ALERT - Session: ${currentSessionId}, Risk: ${riskLevel}, Time: ${new Date()}`);
        }

        // Generate response
        const botResponse = generateChatResponse(message, riskLevel, chatSession.messages);
        
        // Add bot message
        chatSession.messages.push({
            content: botResponse,
            sender: 'bot'
        });

        chatSession.updatedAt = new Date();
        await chatSession.save();

        res.json({
            response: botResponse,
            sessionId: currentSessionId,
            riskLevel: riskLevel
        });

    } catch (error) {
        console.error('Chat error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get chat history
app.get('/api/chat/history/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const chatSession = await ChatSession.findOne({ sessionId });
        
        if (!chatSession) {
            return res.status(404).json({ error: 'Chat session not found' });
        }

        res.json({ 
            messages: chatSession.messages,
            riskLevel: chatSession.riskLevel,
            flagged: chatSession.flagged
        });
    } catch (error) {
        console.error('Get chat history error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Enhanced appointment booking
app.post('/api/appointments', [
    body('preferredDate').isISO8601(),
    body('preferredTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
    body('sessionType').isIn(['individual', 'group', 'crisis', 'follow-up']),
    body('contactMethod').isIn(['email', 'phone', 'campus-message']),
    body('contactInfo').trim().isLength({ min: 1 }),
    body('concerns').optional().isLength({ max: 1000 })
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const {
            studentId,
            preferredDate,
            preferredTime,
            sessionType,
            concerns,
            contactMethod,
            contactInfo
        } = req.body;

        // Validate email if contact method is email
        if (contactMethod === 'email') {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(contactInfo)) {
                return res.status(400).json({ error: 'Invalid email format' });
            }
        }

        // Check if the preferred slot is available
        const appointmentDate = new Date(preferredDate);
        const existingAppointment = await Appointment.findOne({
            preferredDate: appointmentDate,
            preferredTime,
            status: { $in: ['pending', 'confirmed'] }
        });

        if (existingAppointment) {
            return res.status(409).json({ error: 'Time slot not available' });
        }

        // Set priority based on session type
        let priority = 'medium';
        if (sessionType === 'crisis') priority = 'urgent';
        else if (sessionType === 'follow-up') priority = 'high';

        const appointment = new Appointment({
            studentId: studentId || undefined,
            preferredDate: appointmentDate,
            preferredTime,
            sessionType,
            concerns: concerns || '',
            contactMethod,
            contactInfo,
            priority
        });

        await appointment.save();

        // Send confirmation email if email contact method and transporter is available
        if (contactMethod === 'email' && transporter) {
            try {
                await transporter.sendMail({
                    from: process.env.EMAIL_USER,
                    to: contactInfo,
                    subject: 'MindCare - Appointment Request Confirmation',
                    html: `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                            <h2 style="color: #8b5cf6;">Appointment Request Confirmed</h2>
                            <p>Your counseling appointment request has been received and is being processed:</p>
                            <div style="background: #f3f4f6; padding: 20px; border-radius: 10px; margin: 20px 0;">
                                <ul style="list-style: none; padding: 0;">
                                    <li><strong>Date:</strong> ${appointmentDate.toLocaleDateString()}</li>
                                    <li><strong>Time:</strong> ${preferredTime}</li>
                                    <li><strong>Type:</strong> ${sessionType}</li>
                                    <li><strong>Priority:</strong> ${priority}</li>
                                </ul>
                            </div>
                            <p>Our team will contact you within 24 hours to confirm availability and provide further details.</p>
                            <p style="color: #dc2626;"><strong>If you need immediate assistance, please call our crisis line or emergency services.</strong></p>
                            <hr style="margin: 30px 0;">
                            <p style="font-size: 12px; color: #6b7280;">This is an automated message from MindCare Mental Health Support System.</p>
                        </div>
                    `
                });
            } catch (emailError) {
                console.error('Email sending failed:', emailError);
            }
        }

        res.status(201).json({
            message: 'Appointment request submitted successfully',
            appointmentId: appointment._id,
            priority: priority
        });

    } catch (error) {
        console.error('Appointment booking error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get available appointment slots
app.get('/api/appointments/available', async (req, res) => {
    try {
        const { date } = req.query;
        
        if (!date) {
            return res.status(400).json({ error: 'Date parameter is required' });
        }

        const timeSlots = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];
        
        const bookedSlots = await Appointment.find({
            preferredDate: new Date(date),
            status: { $in: ['pending', 'confirmed'] }
        }).select('preferredTime');

        const bookedTimes = bookedSlots.map(slot => slot.preferredTime);
        const availableSlots = timeSlots.filter(time => !bookedTimes.includes(time));

        res.json({ 
            availableSlots, 
            totalSlots: timeSlots.length, 
            bookedSlots: bookedTimes.length 
        });

    } catch (error) {
        console.error('Get available slots error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Enhanced forum posts
app.post('/api/forum/posts', [
    body('content').trim().isLength({ min: 10, max: 2000 }),
    body('title').optional().trim().isLength({ max: 200 }),
    body('category').optional().isIn(['general', 'academic-stress', 'social-support', 'mental-health', 'success-stories'])
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { content, title, category } = req.body;

        const post = new ForumPost({
            content: content.trim(),
            title: title ? title.trim() : undefined,
            category: category || 'general',
            isAnonymous: true
        });

        await post.save();

        res.status(201).json({
            message: 'Post submitted for moderation',
            postId: post._id
        });

    } catch (error) {
        console.error('Forum post error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get forum posts with enhanced filtering
app.get('/api/forum/posts', async (req, res) => {
    try {
        const { 
            page = 1, 
            limit = 10, 
            category, 
            sortBy = 'createdAt',
            order = 'desc'
        } = req.query;
        
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        
        const query = { status: 'approved' };
        if (category && category !== 'all') {
            query.category = category;
        }

        const sortOrder = order === 'desc' ? -1 : 1;
        const sortOptions = {};
        sortOptions[sortBy] = sortOrder;

        const posts = await ForumPost.find(query)
            .sort(sortOptions)
            .limit(limitNum)
            .skip((pageNum - 1) * limitNum)
            .select('-__v')
            .lean();

        const total = await ForumPost.countDocuments(query);

        // Increment view count for returned posts
        const postIds = posts.map(post => post._id);
        await ForumPost.updateMany(
            { _id: { $in: postIds } },
            { $inc: { views: 1 } }
        );

        res.json({
            posts,
            totalPages: Math.ceil(total / limitNum),
            currentPage: pageNum,
            total,
            hasNext: pageNum * limitNum < total,
            hasPrev: pageNum > 1
        });

    } catch (error) {
        console.error('Get forum posts error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Add response to forum post
app.post('/api/forum/posts/:postId/responses', [
    body('content').trim().isLength({ min: 5, max: 1000 })
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { postId } = req.params;
        const { content } = req.body;

        const post = await ForumPost.findById(postId);
        if (!post) {
            return res.status(404).json({ error: 'Post not found' });
        }

        if (post.status !== 'approved') {
            return res.status(400).json({ error: 'Cannot respond to unapproved posts' });
        }

        post.responses.push({
            content: content.trim(),
            isAnonymous: true
        });

        post.updatedAt = new Date();
        await post.save();

        res.status(201).json({ message: 'Response added successfully' });

    } catch (error) {
        console.error('Add response error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Emergency contacts
app.get('/api/emergency-contacts', async (req, res) => {
    try {
        const { region, type } = req.query;
        
        const query = { isActive: true };
        if (region) query.region = region;
        if (type) query.type = type;

        const contacts = await EmergencyContact.find(query)
            .select('-__v')
            .sort({ priority: -1, name: 1 });

        res.json({ contacts });
    } catch (error) {
        console.error('Get emergency contacts error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Crisis alert endpoint
app.post('/api/crisis-alert', [
    body('sessionId').optional().isString(),
    body('riskLevel').isIn(['high', 'crisis']),
    body('message').optional().isString()
], async (req, res) => {
    try {
        const { sessionId, riskLevel, message } = req.body;

        // Log crisis alert with more details
        const alertData = {
            sessionId,
            riskLevel,
            message,
            timestamp: new Date().toISOString(),
            userAgent: req.headers['user-agent'],
            ip: req.ip
        };

        console.log(`CRISIS ALERT:`, JSON.stringify(alertData, null, 2));

        // In production, you would:
        // 1. Notify mental health professionals immediately
        // 2. Send alerts to crisis intervention team
        // 3. Log for follow-up and reporting
        // 4. Potentially contact emergency services

        res.json({ 
            message: 'Crisis alert logged successfully',
            alertId: `alert_${Date.now()}`,
            timestamp: alertData.timestamp
        });

    } catch (error) {
        console.error('Crisis alert error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Admin endpoints (with authentication)
app.get('/api/admin/stats', authenticateToken, async (req, res) => {
    try {
        // Check if user is admin
        if (req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const stats = {
            users: {
                total: await User.countDocuments(),
                students: await User.countDocuments({ role: 'student' }),
                counselors: await User.countDocuments({ role: 'counselor' }),
                active: await User.countDocuments({ isActive: true })
            },
            appointments: {
                total: await Appointment.countDocuments(),
                pending: await Appointment.countDocuments({ status: 'pending' }),
                confirmed: await Appointment.countDocuments({ status: 'confirmed' }),
                completed: await Appointment.countDocuments({ status: 'completed' }),
                urgent: await Appointment.countDocuments({ priority: 'urgent' })
            },
            chat: {
                totalSessions: await ChatSession.countDocuments(),
                flaggedSessions: await ChatSession.countDocuments({ flagged: true }),
                crisisLevel: await ChatSession.countDocuments({ riskLevel: 'crisis' }),
                highRisk: await ChatSession.countDocuments({ riskLevel: 'high' })
            },
            forum: {
                totalPosts: await ForumPost.countDocuments(),
                pendingPosts: await ForumPost.countDocuments({ status: 'pending' }),
                approvedPosts: await ForumPost.countDocuments({ status: 'approved' }),
                flaggedPosts: await ForumPost.countDocuments({ status: 'flagged' })
            }
        };

        res.json(stats);
    } catch (error) {
        console.error('Get admin stats error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('Unhandled error:', error);
    
    if (error.name === 'ValidationError') {
        return res.status(400).json({ error: 'Validation error', details: error.message });
    }
    
    if (error.name === 'CastError') {
        return res.status(400).json({ error: 'Invalid ID format' });
    }
    
    res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
    console.log(`MindCare backend server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`MongoDB: ${mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected'}`);
});

module.exports = app;