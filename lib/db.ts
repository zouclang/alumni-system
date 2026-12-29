import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';

const DB_PATH = path.join(process.cwd(), 'data', 'alumni.db');

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    const dataDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    initializeSchema(db);
    autoSeedAdmin(db);
  }
  return db;
}

function autoSeedAdmin(database: Database.Database) {
  try {
    const userCount = database.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
    if (userCount.count === 0) {
      const adminUser = process.env.ADMIN_USERNAME;
      const adminPass = process.env.ADMIN_PASSWORD;
      
      if (adminUser && adminPass) {
        const hash = bcrypt.hashSync(adminPass, 10);
        database.prepare(
          'INSERT INTO users (username, password_hash, role, status) VALUES (?, ?, ?, ?)'
        ).run(adminUser, hash, 'ADMIN', 'APPROVED');
        console.log(`[DB Initialization] Auto-created admin user: ${adminUser} from environment variables.`);
      }
    }
  } catch (error) {
    console.error('[DB Initialization] Failed to auto-seed admin:', error);
  }
}

function initializeSchema(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS alumni (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seq_no INTEGER,
      name TEXT NOT NULL,
      hometown TEXT,
      school_experience TEXT,
      enrollment_year TEXT,
      graduation_year TEXT,
      college TEXT,
      college_normalized TEXT,
      major TEXT,
      degree TEXT,
      phone TEXT,
      interests TEXT,
      qq TEXT,
      wechat_id TEXT,
      wechat_group TEXT,
      dut_verified TEXT,
      birth_month INTEGER,
      gender TEXT,
      region TEXT,
      career_type TEXT,
      company TEXT,
      position TEXT,
      industry TEXT,
      wechat_groups TEXT,
      social_roles TEXT,
      business_desc TEXT,
      is_company_public INTEGER DEFAULT 1,
      is_position_public INTEGER DEFAULT 1,
      is_business_public INTEGER DEFAULT 1,
      is_social_roles_public INTEGER DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      pinyin_name TEXT,
      association_role TEXT,
      status TEXT DEFAULT 'APPROVED'
    );

    CREATE TABLE IF NOT EXISTS school_experiences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alumni_id INTEGER NOT NULL,
      stage TEXT,
      start_year TEXT,
      end_year TEXT,
      college TEXT,
      major TEXT,
      sort_order INTEGER DEFAULT 0,
      FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_alumni_name ON alumni(name);
    CREATE INDEX IF NOT EXISTS idx_alumni_region ON alumni(region);
    CREATE INDEX IF NOT EXISTS idx_alumni_college ON alumni(college_normalized);
    CREATE INDEX IF NOT EXISTS idx_alumni_degree ON alumni(degree);
    CREATE INDEX IF NOT EXISTS idx_alumni_gender ON alumni(gender);
    CREATE INDEX IF NOT EXISTS idx_alumni_career_type ON alumni(career_type);
    CREATE INDEX IF NOT EXISTS idx_alumni_enrollment_year ON alumni(enrollment_year);
    CREATE INDEX IF NOT EXISTS idx_alumni_pinyin_name ON alumni(pinyin_name);
    CREATE INDEX IF NOT EXISTS idx_alumni_company ON alumni(company);
    CREATE INDEX IF NOT EXISTS idx_alumni_industry ON alumni(industry);
    CREATE INDEX IF NOT EXISTS idx_se_alumni_id ON school_experiences(alumni_id);

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      alumni_id INTEGER UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
    CREATE INDEX IF NOT EXISTS idx_users_alumni_id ON users(alumni_id);

    CREATE TABLE IF NOT EXISTS contact_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      target_alumni_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING',
      admin_remark TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      processed_by_user_id INTEGER,
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
      FOREIGN KEY (processed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS correction_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alumni_id INTEGER NOT NULL,
      requester_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING',
      admin_remark TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      processed_by_user_id INTEGER,
      FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (processed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );
  `);

  try {
    database.exec("ALTER TABLE school_experiences ADD COLUMN major TEXT;");
  } catch(e) {}

  try {
    database.exec("ALTER TABLE alumni ADD COLUMN business_desc TEXT;");
  } catch(e) {}

  try {
    database.exec("ALTER TABLE alumni ADD COLUMN pinyin_name TEXT;");
  } catch(e) {}

  try {
    database.exec("ALTER TABLE alumni ADD COLUMN association_role TEXT;");
  } catch(e) {}

  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS contact_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester_id INTEGER,
        target_alumni_id INTEGER,
        reason TEXT,
        status TEXT DEFAULT 'PENDING',
        admin_remark TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    database.exec(`
      CREATE TABLE IF NOT EXISTS correction_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requester_id INTEGER,
        target_alumni_id INTEGER,
        content TEXT,
        status TEXT DEFAULT 'PENDING',
        admin_remark TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
  } catch(e) {}

  try {
    database.exec("ALTER TABLE alumni ADD COLUMN status TEXT DEFAULT 'APPROVED';");
  } catch(e) {}

  try {
    database.exec("UPDATE alumni SET status = 'APPROVED' WHERE seq_no IS NOT NULL AND status != 'APPROVED';");
  } catch(e) {}

  try {
    database.exec("ALTER TABLE contact_requests ADD COLUMN user_notified INTEGER DEFAULT 0;");
  } catch(e) {}

  try {
    database.exec("ALTER TABLE correction_requests ADD COLUMN user_notified INTEGER DEFAULT 0;");
  } catch(e) {}

  try { database.exec("ALTER TABLE alumni ADD COLUMN is_company_public INTEGER DEFAULT 1;"); } catch(e) {}
  try { database.exec("ALTER TABLE alumni ADD COLUMN is_position_public INTEGER DEFAULT 1;"); } catch(e) {}
  try { database.exec("ALTER TABLE alumni ADD COLUMN is_business_public INTEGER DEFAULT 1;"); } catch(e) {}
  try { database.exec("ALTER TABLE school_experiences ADD COLUMN is_public INTEGER DEFAULT 0;"); } catch(e) {}
  try { database.exec("ALTER TABLE alumni ADD COLUMN is_social_roles_public INTEGER DEFAULT 1;"); } catch(e) {}
  
  try { database.exec("ALTER TABLE job_postings ADD COLUMN is_alumni_company INTEGER DEFAULT 1;"); } catch(e) {}

  // Recruitment feature tables
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS job_postings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        publisher_alumni_id INTEGER NOT NULL,
        company_name TEXT NOT NULL,
        use_profile_company INTEGER DEFAULT 1,
        is_alumni_company INTEGER DEFAULT 1,
        job_title TEXT NOT NULL,
        job_type TEXT NOT NULL,
        location TEXT NOT NULL,
        salary_range TEXT NOT NULL,
        description TEXT NOT NULL,
        contact_info TEXT NOT NULL,
        tags TEXT DEFAULT '[]',
        deadline TEXT NOT NULL,
        status TEXT DEFAULT 'ACTIVE',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (publisher_alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS resume_work_experiences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alumni_id INTEGER NOT NULL,
        company TEXT NOT NULL,
        position TEXT NOT NULL,
        location TEXT,
        start_year TEXT NOT NULL,
        end_year TEXT,
        is_current INTEGER DEFAULT 0,
        description TEXT,
        sort_order INTEGER DEFAULT 0,
        FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS resume_skills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alumni_id INTEGER NOT NULL UNIQUE,
        skill_tags TEXT DEFAULT '[]',
        languages TEXT DEFAULT '[]',
        bio TEXT DEFAULT '',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS job_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id INTEGER NOT NULL,
        applicant_alumni_id INTEGER NOT NULL,
        bio_snapshot TEXT DEFAULT '',
        status TEXT DEFAULT 'SUBMITTED',
        is_read_by_publisher INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (job_id) REFERENCES job_postings(id) ON DELETE CASCADE,
        FOREIGN KEY (applicant_alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try { database.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_job_applications_unique ON job_applications(job_id, applicant_alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_job_postings_alumni ON job_postings(publisher_alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_job_postings_status ON job_postings(status, deadline)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_job_applications_job ON job_applications(job_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_job_applications_applicant ON job_applications(applicant_alumni_id)'); } catch(e) {}

  // Resume attachments migration
  try { database.exec("ALTER TABLE resume_skills ADD COLUMN resume_file_url TEXT;"); } catch(e) {}
  try { database.exec("ALTER TABLE resume_skills ADD COLUMN resume_file_name TEXT;"); } catch(e) {}
  try { database.exec("ALTER TABLE resume_skills ADD COLUMN resume_file_size INTEGER DEFAULT 0;"); } catch(e) {}
  try { database.exec("ALTER TABLE resume_skills ADD COLUMN resume_file_uploaded_at DATETIME;"); } catch(e) {}
  try { database.exec("ALTER TABLE job_applications ADD COLUMN resume_file_url TEXT;"); } catch(e) {}
  try { database.exec("ALTER TABLE job_applications ADD COLUMN resume_file_name TEXT;"); } catch(e) {}

  // ── 喜结连理 tables ──────────────────────────────────────────────────────
  // 入驻申请表
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS matchmaking_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alumni_id INTEGER NOT NULL UNIQUE,
        status TEXT DEFAULT 'PENDING',
        reject_reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  // 用户自身条件表
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS matchmaking_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alumni_id INTEGER NOT NULL UNIQUE,
        gender TEXT,
        age INTEGER,
        height INTEGER,
        weight INTEGER,
        hometown TEXT,
        marital_status TEXT,
        region TEXT,
        property_status TEXT,
        annual_income REAL,
        job_type TEXT,
        degree TEXT,
        parents_job TEXT DEFAULT '[]',
        parents_insurance TEXT,
        family_structure TEXT,
        parents_marital TEXT,
        smoking TEXT,
        drinking TEXT,
        schedule TEXT,
        hobbies TEXT DEFAULT '[]',
        personality TEXT DEFAULT '[]',
        profile_completed INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try {
    database.exec("ALTER TABLE matchmaking_profiles ADD COLUMN photo_url TEXT;");
  } catch(e) {}

  // 择偶标准表
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS matchmaking_criteria (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        alumni_id INTEGER NOT NULL UNIQUE,
        age_min INTEGER,
        age_max INTEGER,
        height_min INTEGER,
        height_max INTEGER,
        weight_min INTEGER,
        weight_max INTEGER,
        income_min REAL,
        income_max REAL,
        marital_status TEXT DEFAULT '[]',
        region TEXT DEFAULT '[]',
        property_status TEXT DEFAULT '[]',
        job_type TEXT DEFAULT '[]',
        degree TEXT,
        parents_job TEXT DEFAULT '[]',
        parents_insurance TEXT,
        family_structure TEXT,
        parents_marital TEXT,
        smoking TEXT,
        drinking TEXT,
        schedule TEXT,
        hobbies TEXT DEFAULT '[]',
        personality TEXT DEFAULT '[]',
        criteria_completed INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try {
    database.exec("ALTER TABLE matchmaking_criteria ADD COLUMN match_threshold INTEGER DEFAULT 80;");
  } catch(e) {}

  // 对接申请表
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS matchmaking_connections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        applicant_alumni_id INTEGER NOT NULL,
        target_alumni_id INTEGER NOT NULL,
        status TEXT DEFAULT 'PENDING',
        reject_reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (applicant_alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
        FOREIGN KEY (target_alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
      )
    `);
  } catch(e) {}

  try { database.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_mm_connections_pair ON matchmaking_connections(applicant_alumni_id, target_alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_applications_alumni ON matchmaking_applications(alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_applications_status ON matchmaking_applications(status)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_profiles_alumni ON matchmaking_profiles(alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_criteria_alumni ON matchmaking_criteria(alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_connections_applicant ON matchmaking_connections(applicant_alumni_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_mm_connections_target ON matchmaking_connections(target_alumni_id)'); } catch(e) {}

  try {
    database.exec(`
      INSERT INTO notifications (user_id, type, message)
      SELECT u.id, 'matchmaking', '【喜结连理】功能升级提醒：平台现已支持上传个人近期生活/职业照片，有照片更容易促成心仪对接，快来完善您的相亲档案吧 💖'
      FROM matchmaking_applications ma
      JOIN users u ON u.alumni_id = ma.alumni_id
      WHERE ma.status = 'APPROVED'
      AND NOT EXISTS (
        SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.message LIKE '%功能升级提醒：平台现已支持上传个人近期生活/职业照片%'
      )
    `);
  } catch(e) {}

  // ── 连理供需汇 tables ────────────────────────────────────────────────────
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS supply_demand_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        publisher_user_id INTEGER NOT NULL,
        publisher_alumni_id INTEGER,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        company_name TEXT,
        location TEXT DEFAULT '苏州',
        budget_or_price TEXT,
        description TEXT NOT NULL,
        tags TEXT DEFAULT '[]',
        images TEXT DEFAULT '[]',
        contact_name TEXT NOT NULL,
        contact_phone TEXT NOT NULL,
        contact_wechat TEXT,
        contact_email TEXT,
        is_contact_public INTEGER DEFAULT 0,
        admin_contact TEXT DEFAULT '13913536653',
        status TEXT DEFAULT 'PENDING',
        reject_reason TEXT,
        reviewed_by_user_id INTEGER,
        reviewed_at DATETIME,
        user_notified INTEGER DEFAULT 0,
        view_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (publisher_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (publisher_alumni_id) REFERENCES alumni(id) ON DELETE SET NULL,
        FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
  } catch(e) {}

  try { database.exec('CREATE INDEX IF NOT EXISTS idx_sd_type_status ON supply_demand_posts(type, status)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_sd_publisher ON supply_demand_posts(publisher_user_id)'); } catch(e) {}
  try { database.exec('CREATE INDEX IF NOT EXISTS idx_sd_status_created ON supply_demand_posts(status, created_at DESC)'); } catch(e) {}
  try { database.exec('ALTER TABLE supply_demand_posts ADD COLUMN is_contact_public INTEGER DEFAULT 0;'); } catch(e) {}
  try { database.exec("ALTER TABLE supply_demand_posts ADD COLUMN admin_contact TEXT DEFAULT '13913536653';"); } catch(e) {}
  try { database.exec("ALTER TABLE supply_demand_posts ADD COLUMN images TEXT DEFAULT '[]';"); } catch(e) {}
}

