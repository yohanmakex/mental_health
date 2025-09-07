const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Connect to database
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/mindcare', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

// Import schemas
const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['student', 'counselor', 'admin'], default: 'student' },
  studentId: { type: String, sparse: true, unique: true },
  isVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  lastActive: { type: Date, default: Date.now }
});

const emergencyContactSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true },
  email: String,
  website: String,
  description: String,
  availability: String,
  region: { type: String, default: 'global' },
  type: { type: String, enum: ['crisis', 'general', 'campus', 'national'], default: 'general' },
  isActive: { type: Boolean, default: true },
  priority: { type: Number, default: 0 }
});

const forumPostSchema = new mongoose.Schema({
  content: { type: String, required: true, maxlength: 2000 },
  title: { type: String, maxlength: 200 },
  category: { type: String, default: 'general' },
  isAnonymous: { type: Boolean, default: true },
  status: { type: String, default: 'approved' },
  responses: [{
    content: { type: String, required: true, maxlength: 1000 },
    isAnonymous: { type: Boolean, default: true },
    timestamp: { type: Date, default: Date.now }
  }],
  likes: { type: Number, default: 0 },
  views: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Create models
const User = mongoose.model('User', userSchema);
const EmergencyContact = mongoose.model('EmergencyContact', emergencyContactSchema);
const ForumPost = mongoose.model('ForumPost', forumPostSchema);

async function seedDatabase() {
  try {
    console.log('Starting database seeding...');

    // Clear existing data
    await User.deleteMany({});
    await EmergencyContact.deleteMany({});
    await ForumPost.deleteMany({});

    console.log('Cleared existing data');

    // Create demo users
    const saltRounds = 12;
    const demoUsers = [
      {
        name: 'Admin User',
        email: 'admin@mindcare.com',
        passwordHash: await bcrypt.hash('admin123', saltRounds),
        role: 'admin'
      },
      {
        name: 'Dr. Sarah Smith',
        email: 'counselor@mindcare.com',
        passwordHash: await bcrypt.hash('counselor123', saltRounds),
        role: 'counselor'
      },
      {
        name: 'John Doe',
        email: 'student@mindcare.com',
        passwordHash: await bcrypt.hash('student123', saltRounds),
        role: 'student',
        studentId: 'STU001'
      },
      {
        name: 'Jane Smith',
        email: 'jane@university.edu',
        passwordHash: await bcrypt.hash('password123', saltRounds),
        role: 'student',
        studentId: 'STU002'
      }
    ];

    await User.insertMany(demoUsers);
    console.log(`Seeded ${demoUsers.length} demo users`);

    // Seed Emergency Contacts
    const emergencyContacts = [
      {
        name: "KIRAN Mental Health Helpline",
        phone: "1800-599-0019",
        email: "support@kiranservices.org",
        description: "24/7 toll-free mental health support",
        availability: "24/7",
        region: "India",
        type: "crisis",
        priority: 10
      },
      {
        name: "Vandrevala Foundation Helpline",
        phone: "1966-2029-090",
        email: "help@vandrevalafoundation.com",
        description: "Free 24x7 mental health support and suicide prevention",
        availability: "24/7",
        region: "India",
        type: "crisis",
        priority: 9
      },
      {
        name: "iCall Helpline",
        phone: "9152-987-821",
        email: "icall@tiss.edu",
        description: "Counseling service by TISS",
        availability: "Monday-Saturday, 8 AM-10 PM",
        region: "India",
        type: "general",
        priority: 8
      },
      {
        name: "Sneha India",
        phone: "044-2464-0050",
        email: "help@snehaindia.org",
        description: "Suicide prevention helpline",
        availability: "24/7",
        region: "Chennai",
        type: "crisis",
        priority: 7
      },
      {
        name: "Aasra Mumbai",
        phone: "022-2754-6669",
        email: "aasrahelpline@yahoo.com",
        description: "24-hour crisis helpline",
        availability: "24/7",
        region: "Mumbai",
        type: "crisis",
        priority: 7
      },
      {
        name: "Campus Crisis Line",
        phone: "+91-98765-43210",
        email: "crisis@university.edu",
        description: "Dedicated campus mental health support",
        availability: "24/7",
        region: "Campus",
        type: "campus",
        priority: 9
      },
      {
        name: "Emergency Services",
        phone: "112",
        description: "National emergency services",
        availability: "24/7",
        region: "India",
        type: "crisis",
        priority: 10
      },
      {
        name: "Campus Counseling Center",
        phone: "+91-99999-11111",
        email: "counseling@university.edu",
        description: "Professional counseling services for students",
        availability: "Monday-Friday, 9 AM-5 PM",
        region: "Campus",
        type: "general",
        priority: 8
      }
    ];

    await EmergencyContact.insertMany(emergencyContacts);
    console.log(`Seeded ${emergencyContacts.length} emergency contacts`);

    // Seed Sample Forum Posts
    const samplePosts = [
      {
        title: "Dealing with Exam Anxiety",
        content: "I've been struggling with severe anxiety before exams. My heart races and I can't concentrate. Has anyone found techniques that really work? I've tried some breathing exercises but I'm looking for more strategies.",
        category: "academic-stress",
        responses: [
          {
            content: "I used to have the same problem! Deep breathing exercises really helped me. Try the 4-7-8 technique before exams. Also, I found that studying in the same room where I'll take the exam helps reduce anxiety.",
          },
          {
            content: "Have you tried progressive muscle relaxation? There are guided videos online that walk you through it. Also, talking to a counselor really helped me understand my anxiety patterns.",
          },
          {
            content: "Creating a pre-exam routine helped me a lot. I do the same things before every exam - eat the same breakfast, arrive early, do some light stretching. It gives me a sense of control.",
          }
        ],
        likes: 15,
        views: 234,
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
      },
      {
        title: "Feeling Isolated on Campus",
        content: "Starting my second year but still feel like I don't belong here. Everyone seems to have their groups already formed. Any advice on making connections? Sometimes I eat lunch alone and it makes me feel really lonely.",
        category: "social-support",
        responses: [
          {
            content: "Join clubs! That's how I met my best friends. Even if you're shy, there's usually something for everyone. I joined the photography club and found people who shared my interests.",
          },
          {
            content: "Study groups in your classes are a great way to meet people with similar academic interests. Even if you're introverted, having a common goal makes it easier to connect.",
          },
          {
            content: "Volunteer work helped me feel more connected to the campus community. Plus it's rewarding! I volunteer at the campus food bank and have met some amazing people.",
          },
          {
            content: "Don't give up! I felt the same way my first year. Try saying hi to people in your dorm or asking classmates about assignments. Small interactions can lead to friendships.",
          }
        ],
        likes: 23,
        views: 567,
        createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000) // 5 hours ago
      },
      {
        title: "Success Story: Overcoming Social Anxiety",
        content: "Just wanted to share that after months of working with a counselor and practicing the techniques shared here, I finally gave my first presentation without a panic attack! Thank you to this community for the support. If you're struggling with social anxiety, please know that it gets better with help and practice.",
        category: "success-stories",
        responses: [
          {
            content: "This is so inspiring! I'm working on my social anxiety too. What techniques helped you the most?",
          },
          {
            content: "Congratulations! Your post gives me hope. I have a presentation next week and I'm terrified, but reading this helps.",
          },
          {
            content: "Thank you for sharing your success! It's important for others to see that recovery is possible. You should be proud of your progress.",
          },
          {
            content: "Amazing! I remember when you first posted about your anxiety. It's wonderful to see how far you've come. Keep it up!",
          }
        ],
        likes: 45,
        views: 892,
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000) // 1 day ago
      },
      {
        title: "Managing Sleep Issues During Finals",
        content: "Anyone else having trouble sleeping during finals week? I'm exhausted but my mind won't shut off when I try to sleep. I keep thinking about all the studying I need to do. Any tips for better sleep during stressful times?",
        category: "academic-stress",
        responses: [
          {
            content: "Try the '4-7-8' breathing technique right before bed. It really helps calm your mind. Also, no screens for at least an hour before sleep.",
          },
          {
            content: "I make a to-do list for the next day before bed. It helps get all those thoughts out of my head so I can relax. Writing it down makes me feel more in control.",
          }
        ],
        likes: 8,
        views: 156,
        createdAt: new Date(Date.now() - 12 * 60 * 60 * 1000) // 12 hours ago
      },
      {
        title: "Finding Balance: Work, Study, and Mental Health",
        content: "I'm working part-time while being a full-time student and it's getting overwhelming. How do you all manage everything without burning out? I feel like I'm always behind on something and it's affecting my mental health.",
        category: "general",
        responses: [
          {
            content: "Time blocking saved my life! I schedule everything, including breaks and self-care time. It helps me see where my time actually goes and prioritize better.",
          },
          {
            content: "Remember that it's okay to not be perfect at everything. I had to learn to say no to some things to maintain my mental health. Your wellbeing comes first.",
          },
          {
            content: "Have you talked to your academic advisor? Sometimes they can help you adjust your course load or connect you with resources you didn't know existed.",
          }
        ],
        likes: 12,
        views: 278,
        createdAt: new Date(Date.now() - 18 * 60 * 60 * 1000) // 18 hours ago
      }
    ];

    await ForumPost.insertMany(samplePosts);
    console.log(`Seeded ${samplePosts.length} forum posts`);

    console.log('Database seeding completed successfully!');
    console.log('\nDemo user credentials:');
    console.log('Admin: admin@mindcare.com / admin123');
    console.log('Counselor: counselor@mindcare.com / counselor123');
    console.log('Student: student@mindcare.com / student123');

  } catch (error) {
    console.error('Error seeding database:', error);
  } finally {
    mongoose.connection.close();
  }
}

// Run the seeding function
seedDatabase();