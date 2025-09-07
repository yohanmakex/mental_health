const mongoose = require('mongoose');
require('dotenv').config();

// Use the same connection as your app
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/mindcare', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
});

// Use the same schema as your app
const appointmentSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    studentId: String,
    preferredDate: { type: Date, required: true },
    preferredTime: { type: String, required: true },
    sessionType: { type: String, required: true, enum: ['individual', 'group', 'crisis', 'follow-up'] },
    concerns: { type: String, maxlength: 1000 },
    contactMethod: { type: String, required: true, enum: ['email', 'phone', 'campus-message'] },
    contactInfo: { type: String, required: true },
    status: { type: String, default: 'pending', enum: ['pending', 'confirmed', 'cancelled', 'completed', 'no-show'] },
    counselorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    counselorNotes: String,
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const Appointment = mongoose.model('Appointment', appointmentSchema);

async function checkAppointments() {
    try {
        console.log('🔍 Checking appointments in database...\n');
        
        // Count all appointments
        const totalCount = await Appointment.countDocuments();
        console.log(`📊 Total appointments in database: ${totalCount}`);
        
        if (totalCount === 0) {
            console.log('❌ No appointments found in the database');
            console.log('\n🔧 Possible reasons:');
            console.log('1. Appointment creation failed silently');
            console.log('2. Wrong database/collection being queried');
            console.log('3. Validation errors during save');
            return;
        }
        
        // Get all appointments
        const appointments = await Appointment.find().sort({ createdAt: -1 });
        
        console.log('\n📋 Found appointments:');
        appointments.forEach((apt, index) => {
            console.log(`\n--- Appointment ${index + 1} ---`);
            console.log(`ID: ${apt._id}`);
            console.log(`Date: ${apt.preferredDate}`);
            console.log(`Time: ${apt.preferredTime}`);
            console.log(`Type: ${apt.sessionType}`);
            console.log(`Contact: ${apt.contactInfo}`);
            console.log(`Status: ${apt.status}`);
            console.log(`Created: ${apt.createdAt}`);
        });
        
    } catch (error) {
        console.error('❌ Error checking appointments:', error);
    } finally {
        mongoose.connection.close();
    }
}

checkAppointments();