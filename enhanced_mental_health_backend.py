from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, Security
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, validator
from typing import Optional, Dict, List, Tuple
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification, pipeline
import numpy as np
from datetime import datetime, timedelta
import hashlib
import jwt
import re
import logging
from cryptography.fernet import Fernet
import redis
import asyncio
from dataclasses import dataclass
import os
from enum import Enum

# Enhanced security and logging setup
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="MindCare Enhanced Backend", version="2.0")
security = HTTPBearer()

# Environment variables for security
ENCRYPTION_KEY = os.getenv("ENCRYPTION_KEY")
if not ENCRYPTION_KEY:
    ENCRYPTION_KEY = Fernet.generate_key()
    logger.warning("Generated new encryption key. In production, set ENCRYPTION_KEY environment variable.")
else:
    ENCRYPTION_KEY = ENCRYPTION_KEY.encode() if isinstance(ENCRYPTION_KEY, str) else ENCRYPTION_KEY

JWT_SECRET = os.getenv("JWT_SECRET", "your-super-secret-jwt-key")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")

# Initialize encryption
cipher = Fernet(ENCRYPTION_KEY)

# Initialize Redis with error handling
try:
    redis_client = redis.from_url(REDIS_URL, decode_responses=True)
    redis_client.ping()  # Test connection
    logger.info("Redis connection established")
except Exception as e:
    logger.warning(f"Redis connection failed: {e}. Using in-memory storage.")
    redis_client = None

class SeverityLevel(Enum):
    LOW = 1
    MODERATE = 2
    HIGH = 3
    CRITICAL = 4

class LanguageCode(Enum):
    EN = "en"
    HI = "hi"
    MR = "mr"

@dataclass
class CrisisIndicators:
    severity: SeverityLevel
    indicators: List[str]
    confidence: float
    requires_immediate_intervention: bool

class EnhancedMentalHealthAI:
    def __init__(self):
        # Load specialized models with error handling
        try:
            # Use the correct standard model identifier
            model_name = "distilbert-base-uncased-finetuned-sst-2-english"
            self.crisis_model = AutoModelForSequenceClassification.from_pretrained(model_name)
            self.crisis_tokenizer = AutoTokenizer.from_pretrained(model_name)
            logger.info("Crisis detection model loaded successfully")
        except Exception as e:
            logger.error(f"Error loading crisis model: {e}")
            # Fallback to basic sentiment analysis
            self.crisis_model = None
            self.crisis_tokenizer = None
        
        # Multi-language sentiment analysis with fallback
        try:
            self.sentiment_pipeline = pipeline(
                "sentiment-analysis",
                model="cardiffnlp/twitter-xlm-roberta-base-sentiment"
            )
            logger.info("Sentiment analysis model loaded successfully")
        except Exception as e:
            logger.warning(f"Error loading multilingual model: {e}. Using default model.")
            try:
                # Fallback to standard sentiment analysis
                self.sentiment_pipeline = pipeline("sentiment-analysis")
                logger.info("Default sentiment analysis model loaded")
            except Exception as e2:
                logger.error(f"Error loading any sentiment model: {e2}")
                self.sentiment_pipeline = None
        
        # Load crisis patterns with weights
        self.crisis_patterns = self._load_enhanced_crisis_patterns()
        
        # Response templates with context awareness
        self.response_templates = self._load_contextual_responses()
        
    def _load_enhanced_crisis_patterns(self) -> Dict:
        """Enhanced crisis detection patterns with severity scoring"""
        return {
            LanguageCode.EN: {
                'critical': [
                    (r'\b(kill|harm|hurt)\s+(myself|me)\b', 0.95),
                    (r'\bsuicide\b', 0.90),
                    (r'\bend\s+it\s+all\b', 0.85),
                    (r'\bno\s+point\s+living\b', 0.85),
                    (r'\bwant\s+to\s+die\b', 0.90),
                    (r'\bbetter\s+off\s+dead\b', 0.85),
                ],
                'high': [
                    (r'\bcan\'?t\s+take\s+it\b', 0.70),
                    (r'\bnothing\s+matters\b', 0.65),
                    (r'\bhopeless\b', 0.60),
                    (r'\bworthless\b', 0.65),
                    (r'\bgive\s+up\b', 0.55),
                    (r'\balone\s+forever\b', 0.60),
                ],
                'moderate': [
                    (r'\boverwhelmed\b', 0.45),
                    (r'\bstressed\s+out\b', 0.40),
                    (r'\bcan\'?t\s+cope\b', 0.50),
                    (r'\bburning\s+out\b', 0.45),
                ]
            },
            LanguageCode.HI: {
                'critical': [
                    (r'\b(मरना|आत्महत्या)\b', 0.95),
                    (r'\b(खुद\s+को\s+मारना|नुकसान)\b', 0.90),
                    (r'\b(जिंदगी\s+खत्म)\b', 0.85),
                ],
                'high': [
                    (r'\b(निराश|हताश)\b', 0.70),
                    (r'\b(अकेला|बेकार)\b', 0.65),
                ],
                'moderate': [
                    (r'\b(परेशान|तनाव)\b', 0.45),
                ]
            },
            LanguageCode.MR: {
                'critical': [
                    (r'\b(मरणे|आत्महत्या)\b', 0.95),
                    (r'\b(स्वतःला\s+मारणे)\b', 0.90),
                ],
                'high': [
                    (r'\b(निराश|हताश)\b', 0.70),
                    (r'\b(एकटा|निरुपयोगी)\b', 0.65),
                ],
                'moderate': [
                    (r'\b(त्रास|ताण)\b', 0.45),
                ]
            }
        }
    
    def _load_contextual_responses(self) -> Dict:
        """Contextual response templates based on user history and current state"""
        return {
            LanguageCode.EN: {
                'crisis_immediate': [
                    "I'm very concerned about what you're sharing. Your safety is the most important thing right now. Please reach out immediately to emergency services (112) or the crisis helpline (1800-599-0019). A counselor can connect with you right now. Would you like me to help you connect?",
                    "What you're feeling is incredibly difficult, and I want you to know that help is available right now. Please don't go through this alone - call 112 for immediate help or 1800-599-0019 to speak with a mental health professional immediately."
                ],
                'crisis_followup': [
                    "Thank you for sharing something so personal with me. How are you feeling right this moment? Are you in a safe place? Let's focus on getting you connected with someone who can provide immediate support.",
                    "I hear that you're in tremendous pain right now. You've taken a brave step by reaching out. Can you tell me if you're somewhere safe? I'd like to help you connect with emergency support."
                ],
                'high_concern': [
                    "I can hear how much you're struggling right now. These feelings are valid and concerning. Would you like to try a grounding technique together while we also explore getting you connected with professional support?",
                    "It sounds like you're carrying a heavy emotional burden. Let's work through this step by step. First, are you somewhere safe? Then we can focus on some immediate coping strategies and connecting you with help."
                ],
                'supportive_followup': [
                    "I'm glad you felt comfortable sharing that with me. How has your day been overall? Sometimes talking through specific moments can help us understand patterns.",
                    "Thank you for trusting me with how you're feeling. What's been the most challenging part of your day? Let's see if we can break this down into manageable pieces."
                ]
            },
            LanguageCode.HI: {
                'crisis_immediate': [
                    "आपने जो बताया है उससे मुझे बहुत चिंता है। अभी आपकी सुरक्षा सबसे महत्वपूर्ण है। कृपया तुरंत आपातकालीन सेवाओं (112) या क्राइसिस हेल्पलाइन (1800-599-0019) से संपर्क करें।"
                ],
                'high_concern': [
                    "मैं समझ सकता हूं कि आप कितनी मुश्किल में हैं। क्या हम साथ में कोई ग्राउंडिंग तकनीक करें और फिर आपको पेशेवर सहायता से जोड़ने की बात करें?"
                ],
                'supportive_followup': [
                    "आपने मुझसे अपनी बात साझा की, इसके लिए धन्यवाद। आज आपका दिन कैसा रहा? कभी-कभी विशेष क्षणों के बारे में बात करने से पैटर्न समझने में मदद मिलती है।"
                ]
            },
            LanguageCode.MR: {
                'crisis_immediate': [
                    "तुम्ही जे सांगितले त्यावरून मला खूप चिंता वाटते. आत्ता तुमची सुरक्षितता सर्वात महत्वाची आहे. कृपया आपत्कालीन सेवांशी (112) किंवा क्रायसिस हेल्पलाइनशी (1800-599-0019) लगेच संपर्क करा."
                ],
                'high_concern': [
                    "तुम्ही किती अडचणीत आहात हे मी समजू शकतो. आपण एकत्र काही ग्राउंडिंग तंत्र करू का आणि मग तुम्हाला व्यावसायिक मदतीशी जोडण्याची चर्चा करू?"
                ],
                'supportive_followup': [
                    "तुम्ही माझ्याशी तुमच्या भावना शेअर केल्या याबद्दल धन्यवाद. आज तुमचा दिवस कसा गेला? कधीकधी विशिष्ट क्षणांबद्दल बोलल्याने पॅटर्न समजण्यात मदत होते."
                ]
            }
        }

    def detect_crisis(self, text: str, language: LanguageCode, user_history: List[str] = None) -> CrisisIndicators:
        """Enhanced crisis detection with ML and pattern matching"""
        indicators = []
        total_score = 0.0
        max_severity = SeverityLevel.LOW
        
        patterns = self.crisis_patterns.get(language, {})
        
        # Pattern-based detection
        for severity, pattern_list in patterns.items():
            for pattern, weight in pattern_list:
                if re.search(pattern, text, re.IGNORECASE):
                    indicators.append(f"{severity}_{pattern}")
                    total_score += weight
                    
                    if severity == 'critical':
                        max_severity = SeverityLevel.CRITICAL
                    elif severity == 'high' and max_severity.value < 3:
                        max_severity = SeverityLevel.HIGH
                    elif severity == 'moderate' and max_severity.value < 2:
                        max_severity = SeverityLevel.MODERATE
        
        # ML-based sentiment analysis
        if self.sentiment_pipeline:
            try:
                sentiment_result = self.sentiment_pipeline(text[:512])  # Truncate for model limits
                if sentiment_result[0]['label'] == 'NEGATIVE' and sentiment_result[0]['score'] > 0.8:
                    total_score += 0.3
                    indicators.append(f"negative_sentiment_{sentiment_result[0]['score']:.2f}")
            except Exception as e:
                logger.warning(f"Sentiment analysis failed: {e}")
        
        # Historical context analysis
        if user_history:
            recent_negative = sum(1 for msg in user_history[-5:] 
                                if any(word in msg.lower() for word in ['sad', 'depressed', 'hopeless', 'alone']))
            if recent_negative >= 3:
                total_score += 0.2
                indicators.append("consistent_negative_history")
        
        # Determine final severity and intervention need
        confidence = min(total_score, 1.0)
        requires_immediate_intervention = max_severity == SeverityLevel.CRITICAL or confidence > 0.85
        
        return CrisisIndicators(
            severity=max_severity,
            indicators=indicators,
            confidence=confidence,
            requires_immediate_intervention=requires_immediate_intervention
        )
    
    def generate_contextual_response(self, text: str, language: LanguageCode, 
                                   crisis_indicators: CrisisIndicators,
                                   user_context: Dict = None) -> str:
        """Generate contextually appropriate responses"""
        
        templates = self.response_templates.get(language, self.response_templates[LanguageCode.EN])
        
        # Select template based on crisis level
        if crisis_indicators.requires_immediate_intervention:
            template_key = 'crisis_immediate'
        elif crisis_indicators.severity == SeverityLevel.HIGH:
            template_key = 'high_concern'
        elif crisis_indicators.severity == SeverityLevel.MODERATE:
            template_key = 'supportive_followup'
        else:
            template_key = 'supportive_followup'
        
        # Select response based on user context
        available_templates = templates.get(template_key, templates['supportive_followup'])
        
        # Simple context-based selection (in production, use more sophisticated logic)
        if user_context and user_context.get('session_count', 0) > 1:
            # Return follow-up style response for returning users
            template_idx = 1 if len(available_templates) > 1 else 0
        else:
            template_idx = 0
        
        return available_templates[template_idx]

# Security utilities
class SecurityManager:
    @staticmethod
    def encrypt_sensitive_data(data: str) -> str:
        """Encrypt sensitive user data"""
        return cipher.encrypt(data.encode()).decode()
    
    @staticmethod
    def decrypt_sensitive_data(encrypted_data: str) -> str:
        """Decrypt sensitive user data"""
        return cipher.decrypt(encrypted_data.encode()).decode()
    
    @staticmethod
    def hash_user_id(user_id: str) -> str:
        """Hash user ID for privacy"""
        return hashlib.sha256(f"{user_id}{JWT_SECRET}".encode()).hexdigest()
    
    @staticmethod
    def create_session_token(user_hash: str) -> str:
        """Create secure session token"""
        payload = {
            'user_hash': user_hash,
            'exp': datetime.utcnow() + timedelta(hours=24),
            'iat': datetime.utcnow()
        }
        return jwt.encode(payload, JWT_SECRET, algorithm='HS256')
    
    @staticmethod
    def validate_session_token(token: str) -> Optional[str]:
        """Validate session token and return user hash"""
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
            return payload.get('user_hash')
        except jwt.ExpiredSignatureError:
            return None
        except jwt.InvalidTokenError:
            return None

# Enhanced data models
class SecureChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    language: LanguageCode = Field(default=LanguageCode.EN)
    session_id: Optional[str] = None
    
    @validator('message')
    def sanitize_message(cls, v):
        # Basic input sanitization
        return re.sub(r'[<>{}]', '', v).strip()

class ChatResponse(BaseModel):
    reply: str
    severity_level: str
    requires_professional_help: bool
    crisis_detected: bool
    session_id: str
    resources: Optional[List[str]] = None

class AuditLog(BaseModel):
    timestamp: datetime
    user_hash: str
    action: str
    severity_level: str
    crisis_detected: bool
    ip_address: Optional[str] = None

# Initialize AI system
ai_system = EnhancedMentalHealthAI()
security_manager = SecurityManager()

# In-memory storage fallback when Redis is not available
memory_storage = {}

# Dependency to get current user
async def get_current_user(credentials: HTTPAuthorizationCredentials = Security(security)):
    user_hash = security_manager.validate_session_token(credentials.credentials)
    if not user_hash:
        raise HTTPException(status_code=401, detail="Invalid session token")
    return user_hash

# Rate limiting
class RateLimiter:
    @staticmethod
    async def check_rate_limit(user_hash: str, max_requests: int = 50, window_minutes: int = 60) -> bool:
        """Check if user has exceeded rate limit"""
        if redis_client:
            key = f"rate_limit:{user_hash}"
            current_count = redis_client.get(key)
            
            if current_count is None:
                redis_client.setex(key, window_minutes * 60, 1)
                return True
            
            if int(current_count) >= max_requests:
                return False
            
            redis_client.incr(key)
            return True
        else:
            # Fallback to in-memory rate limiting
            current_time = datetime.utcnow()
            key = f"rate_limit:{user_hash}"
            
            if key not in memory_storage:
                memory_storage[key] = []
            
            # Clean old entries
            memory_storage[key] = [
                timestamp for timestamp in memory_storage[key]
                if current_time - timestamp < timedelta(minutes=window_minutes)
            ]
            
            if len(memory_storage[key]) >= max_requests:
                return False
            
            memory_storage[key].append(current_time)
            return True

# Audit logging
async def log_interaction(user_hash: str, action: str, severity_level: str, 
                         crisis_detected: bool, ip_address: str = None):
    """Log user interactions for monitoring and compliance"""
    log_entry = AuditLog(
        timestamp=datetime.utcnow(),
        user_hash=user_hash,
        action=action,
        severity_level=severity_level,
        crisis_detected=crisis_detected,
        ip_address=ip_address
    )
    
    if redis_client:
        # Store in encrypted format
        encrypted_log = security_manager.encrypt_sensitive_data(log_entry.json())
        redis_client.lpush("audit_logs", encrypted_log)
        
        # Keep only last 1000 logs per user
        redis_client.ltrim("audit_logs", 0, 999)
    else:
        # Fallback to logging
        logger.info(f"Audit log: {log_entry.json()}")

# API endpoints
@app.post("/auth/create_session")
async def create_session():
    """Create anonymous session for user"""
    anonymous_id = hashlib.sha256(f"{datetime.utcnow()}{os.urandom(16)}".encode()).hexdigest()
    user_hash = security_manager.hash_user_id(anonymous_id)
    session_token = security_manager.create_session_token(user_hash)
    
    return {"session_token": session_token, "expires_in": "24 hours"}

@app.post("/chat", response_model=ChatResponse)
async def enhanced_chat_endpoint(
    request: SecureChatRequest,
    background_tasks: BackgroundTasks,
    user_hash: str = Depends(get_current_user)
):
    """Enhanced chat endpoint with security and crisis detection"""
    
    # Rate limiting
    if not await RateLimiter.check_rate_limit(user_hash):
        raise HTTPException(status_code=429, detail="Rate limit exceeded")
    
    # Get user history (last 10 messages)
    user_history = []
    if redis_client:
        history_key = f"user_history:{user_hash}"
        encrypted_history = redis_client.lrange(history_key, 0, 9)
        user_history = [
            security_manager.decrypt_sensitive_data(msg) 
            for msg in encrypted_history
        ]
    
    # Crisis detection
    crisis_indicators = ai_system.detect_crisis(
        request.message, 
        request.language, 
        user_history
    )
    
    # Generate response
    user_context = {
        'session_count': int(redis_client.get(f"session_count:{user_hash}") or 0) if redis_client else 0,
        'history_length': len(user_history)
    }
    
    response_text = ai_system.generate_contextual_response(
        request.message,
        request.language,
        crisis_indicators,
        user_context
    )
    
    # Store encrypted message in history
    if redis_client:
        history_key = f"user_history:{user_hash}"
        encrypted_message = security_manager.encrypt_sensitive_data(request.message)
        redis_client.lpush(history_key, encrypted_message)
        redis_client.ltrim(history_key, 0, 19)  # Keep last 20 messages
        redis_client.expire(history_key, 86400 * 7)  # Expire after 7 days
    
    # Generate resources based on crisis level
    resources = []
    if crisis_indicators.requires_immediate_intervention:
        resources = ["Emergency Services: 112", "Crisis Helpline: 1800-599-0019", 
                    "Campus Crisis Support: Available 24/7"]
    elif crisis_indicators.severity.value >= 2:
        resources = ["Student Counseling Center", "Peer Support Groups", 
                    "Mental Health Resources", "Campus Health Services"]
    
    # Background logging
    background_tasks.add_task(
        log_interaction,
        user_hash,
        "chat_interaction",
        crisis_indicators.severity.name,
        crisis_indicators.requires_immediate_intervention
    )
    
    # Alert system for high-risk interactions
    if crisis_indicators.requires_immediate_intervention:
        background_tasks.add_task(
            alert_crisis_team,
            user_hash,
            crisis_indicators
        )
    
    return ChatResponse(
        reply=response_text,
        severity_level=crisis_indicators.severity.name,
        requires_professional_help=crisis_indicators.severity.value >= 2,
        crisis_detected=crisis_indicators.requires_immediate_intervention,
        session_id=request.session_id or user_hash[:8],
        resources=resources if resources else None
    )

async def alert_crisis_team(user_hash: str, crisis_indicators: CrisisIndicators):
    """Alert crisis intervention team for immediate response"""
    alert_data = {
        'user_hash': user_hash,
        'timestamp': datetime.utcnow().isoformat(),
        'severity': crisis_indicators.severity.name,
        'indicators': crisis_indicators.indicators,
        'confidence': crisis_indicators.confidence
    }
    
    # In production, this would send alerts to crisis intervention team
    logger.critical(f"CRISIS ALERT: {alert_data}")
    
    # Store in high-priority queue
    if redis_client:
        redis_client.lpush("crisis_alerts", 
                          security_manager.encrypt_sensitive_data(str(alert_data)))

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow(),
        "ai_system": "operational",
        "security": "enabled",
        "redis_connected": redis_client is not None
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)