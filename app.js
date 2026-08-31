const express = require('express');
const session = require('express-session');
const bodyParser = require('body-parser');
const { v4: uuidv4 } = require('uuid');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs'); 

const app = express();
app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({ secret: 'rahasia-negara', resave: false, saveUninitialized: true }));

const db = mysql.createConnection({
    host: 'pterox.biz.id',
    user: 'u476_eligWD3sb3',
    password: 'ABx=e8D7KFLLR4aIxp41r@Ei',
    database: 's476_payroll_db'
});

db.connect((err) => {
    if (err) throw err;
    console.log('Database MySQL Berhasil Konek Coy!');
    
    // OTOMATIS BIKIN AKUN DEFAULT KALAU KOSONG
    db.query("SELECT * FROM users WHERE username = 'user'", (err, results) => {
        if (err) throw err;
        if (results.length === 0) {
            const defaultPass = bcrypt.hashSync('pass', 10);
            db.query("INSERT INTO users (username, password, email, phone) VALUES ('user', ?, 'admin@yamadacostum.com', '08123456789')", [defaultPass]);
            console.log("Akun Default Dibuat -> Username: user | Password: pass");
        }
    });
});

const cekAdmin = (req, res, next) => {
    if (req.session.isAdmin) return next();
    res.redirect('/login');
};

// --- ROUTES KARYAWAN ---
app.get('/', (req, res) => res.render('index', { error: null }));

app.post('/cek-struk', (req, res) => {
    const { id_struk } = req.body;
    db.query('SELECT * FROM pekerjaan WHERE id_struk = ?', [id_struk], (err, results) => {
        if (err) throw err;
        if (results.length > 0) {
            const grandTotal = results.reduce((sum, row) => sum + row.subtotal, 0);
            res.render('slip', { items: results, header: results[0], grandTotal });
        } else {
            res.render('index', { error: 'ID Struk tidak ditemukan!' });
        }
    });
});

// --- ROUTES AUTH & PROFIL ---
app.get('/login', (req, res) => res.render('login', { error: null }));

app.post('/login', (req, res) => {
    const { username, password } = req.body;
    db.query('SELECT * FROM users WHERE username = ?', [username], (err, results) => {
        if (err) throw err;
        if (results.length > 0) {
            const user = results[0];
            if (bcrypt.compareSync(password, user.password)) {
                req.session.isAdmin = true;
                req.session.userId = user.id;
                return res.redirect('/admin');
            }
        }
        res.render('login', { error: 'Username atau Password salah!' });
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

app.get('/profile', cekAdmin, (req, res) => {
    db.query('SELECT * FROM users WHERE id = ?', [req.session.userId], (err, results) => {
        if (err) throw err;
        res.render('profile', { user: results[0], msg: req.query.msg });
    });
});

app.post('/profile/update-info', cekAdmin, (req, res) => {
    const { email, phone } = req.body;
    db.query('UPDATE users SET email = ?, phone = ? WHERE id = ?', [email, phone, req.session.userId], (err) => {
        if (err) throw err;
        res.redirect('/profile?msg=info_updated');
    });
});

app.post('/profile/update-password', cekAdmin, (req, res) => {
    const { old_password, new_password, confirm_password } = req.body;
    if (new_password !== confirm_password) return res.redirect('/profile?msg=pass_mismatch');

    db.query('SELECT password FROM users WHERE id = ?', [req.session.userId], (err, results) => {
        if (err) throw err;
        const isValid = bcrypt.compareSync(old_password, results[0].password);
        if (!isValid) return res.redirect('/profile?msg=pass_wrong');

        const hashed = bcrypt.hashSync(new_password, 10);
        db.query('UPDATE users SET password = ? WHERE id = ?', [hashed, req.session.userId], (err) => {
            if (err) throw err;
            res.redirect('/profile?msg=pass_updated');
        });
    });
});

// --- ROUTES DATA MASTER ---
app.get('/master', cekAdmin, (req, res) => {
    db.query('SELECT * FROM penjahit ORDER BY nama ASC', (err, penjahits) => {
        if (err) throw err;
        db.query('SELECT * FROM baju ORDER BY nama_baju ASC', (err, bajus) => {
            if (err) throw err;
            res.render('master', { penjahits, bajus });
        });
    });
});

app.post('/master/add-penjahit', cekAdmin, (req, res) => {
    db.query('INSERT INTO penjahit (nama, jabatan) VALUES (?, ?)', [req.body.nama, req.body.jabatan], (err) => {
        if (err) throw err;
        res.redirect('/master');
    });
});

app.post('/master/add-baju', cekAdmin, (req, res) => {
    const { nama_baju, ukuran, tarif_jahit } = req.body;
    db.query('INSERT INTO baju (nama_baju, ukuran, tarif_jahit) VALUES (?, ?, ?)', [nama_baju, ukuran, tarif_jahit], (err) => {
        if (err) throw err;
        res.redirect('/master');
    });
});

// --- ROUTES ADMIN DASHBOARD ---
app.get('/admin', cekAdmin, (req, res) => {
    const qPending = "SELECT nama, jabatan, SUM(subtotal) as total_sementara, COUNT(*) as total_pekerjaan FROM pekerjaan WHERE status = 'Belum Dibayar' GROUP BY nama, jabatan";
    const qDone = "SELECT id_struk, nama, tanggal, SUM(subtotal) as grand_total FROM pekerjaan WHERE status = 'Sudah Dibayar' GROUP BY id_struk, nama, tanggal ORDER BY MAX(id) DESC";
    const qPenjahit = "SELECT * FROM penjahit ORDER BY nama ASC";
    const qBaju = "SELECT * FROM baju ORDER BY nama_baju ASC";

    db.query(qPending, (err, pending) => {
        if (err) throw err;
        db.query(qDone, (err, generated) => {
            if (err) throw err;
            db.query(qPenjahit, (err, penjahits) => {
                if (err) throw err;
                db.query(qBaju, (err, bajus) => {
                    if (err) throw err;
                    res.render('admin', { pending, generated, penjahits, bajus });
                });
            });
        });
    });
});

app.post('/admin/input-kerja', cekAdmin, (req, res) => {
    const { id_penjahit, id_baju, jumlah_baju } = req.body;
    
    db.query('SELECT * FROM penjahit WHERE id = ?', [id_penjahit], (err, pRes) => {
        if (err) throw err;
        const penjahit = pRes[0];
        
        db.query('SELECT * FROM baju WHERE id = ?', [id_baju], (err, bRes) => {
            if (err) throw err;
            const baju = bRes[0];
            const namaBajuFull = `${baju.nama_baju} (Ukuran: ${baju.ukuran})`;
            const subtotal = parseInt(baju.tarif_jahit) * parseInt(jumlah_baju);

            db.query('INSERT INTO pekerjaan (nama, jabatan, baju, tarif_baju, jumlah_baju, subtotal) VALUES (?, ?, ?, ?, ?, ?)', 
            [penjahit.nama, penjahit.jabatan, namaBajuFull, baju.tarif_jahit, jumlah_baju, subtotal], (err) => {
                if (err) throw err;
                res.redirect('/admin');
            });
        });
    });
});
// Route buat buka struk langsung lewat Link (diklik dari admin)
app.get('/struk/:id_struk', (req, res) => {
    const id_struk = req.params.id_struk;
    db.query('SELECT * FROM pekerjaan WHERE id_struk = ?', [id_struk], (err, results) => {
        if (err) throw err;
        if (results.length > 0) {
            const grandTotal = results.reduce((sum, row) => sum + row.subtotal, 0);
            res.render('slip', { items: results, header: results[0], grandTotal });
        } else {
            res.render('index', { error: 'ID Struk tidak ditemukan!' });
        }
    });
});
app.post('/admin/cetak-struk', cekAdmin, (req, res) => {
    const { nama } = req.body;
    const idStruk = uuidv4().split('-')[0].toUpperCase();
    const tanggal = new Date().toLocaleDateString('id-ID');
    
    db.query("UPDATE pekerjaan SET id_struk = ?, status = 'Sudah Dibayar', tanggal = ? WHERE nama = ? AND status = 'Belum Dibayar'", [idStruk, tanggal, nama], (err) => {
        if (err) throw err;
        res.redirect('/admin');
    });
});
// --- ROUTE BIKIN USER BARU DENGAN OTP ---
app.get('/makeuser', (req, res) => {
    res.render('makeuser', { error: null, success: null });
});

app.post('/makeuser', (req, res) => {
    const { username, password, email, phone, otp } = req.body;
    
    // INI KODE RAHASIANYA CUK, BEBAS LO GANTI MAU APA AJA
    const KODE_RAHASIA = "kontol"; 

    if (otp !== KODE_RAHASIA) {
        return res.render('makeuser', { error: 'Kode OTP Salah! Lu siapa woy?', success: null });
    }

    // Cek apakah username udah ada di database
    db.query('SELECT * FROM users WHERE username = ?', [username], (err, results) => {
        if (err) throw err;
        if (results.length > 0) {
            return res.render('makeuser', { error: 'Username udah ada yang pake!', success: null });
        }

        // Kalau aman, Hash passwordnya dan masukin ke database
        const hashedPass = bcrypt.hashSync(password, 10);
        db.query('INSERT INTO users (username, password, email, phone) VALUES (?, ?, ?, ?)', 
        [username, hashedPass, email, phone], (err) => {
            if (err) throw err;
            res.render('makeuser', { error: null, success: 'Akun berhasil dibuat! Silakan Login.' });
        });
    });
});
app.listen(3000, () => {
    console.log('Server jalan di http://localhost:3000');
});
