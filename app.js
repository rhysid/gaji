const express = require('express');
const app = express()

app.get('/', async(req,res) => {
    res.send("Project Gaji")
})

app.listen(3000)
