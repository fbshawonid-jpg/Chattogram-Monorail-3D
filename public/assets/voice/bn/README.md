# Bangla Voice Announcement Recordings

Place natural recorded `.mp3` files in this folder (`public/assets/voice/bn/`) and list each filename inside `manifest.json` under `"available"`. The game automatically checks `manifest.json`, plays chained natural recordings when present, and falls back to device `speechSynthesis` only for clips not yet recorded.

## Common Phrases
| Filename | Bangla Sentence |
| --- | --- |
| `welcome_doors_closing.mp3` | স্বাগতম। দরজা শীঘ্রই বন্ধ হবে। |
| `doors_open_10s.mp3` | দরজা ১০ সেকেন্ড খোলা থাকবে। |
| `exit_safely.mp3` | অনুগ্রহ করে সাবধানে নামুন। |

## Line 1 (Kalurghat → Shah Amanat Airport)
For each station ID below (`bahaddarhat`, `chawkbazar`, `lalkhan`, `dewanhat`, `tigerpass`, `airport`), record:
- `next_<id>.mp3` — পরবর্তী স্টেশন: <বাংলা নাম>
- `arrived_<id>.mp3` — এখন <বাংলা নাম> স্টেশনে পৌঁছেছে।
- `dest_approaching_<id>.mp3` — আপনার গন্তব্য <বাংলা নাম> স্টেশনে পৌঁছাতে যাচ্ছি।
- `dest_arrived_<id>.mp3` — আমরা <বাংলা নাম> স্টেশনে পৌঁছে গেছি।

| Station ID | বাংলা নাম |
| --- | --- |
| `bahaddarhat` | বহদ্দারহাট |
| `chawkbazar` | চকবাজার |
| `lalkhan` | লালখান বাজার |
| `dewanhat` | দেওয়ানহাট |
| `tigerpass` | টাইগার পাস |
| `airport` | শাহ আমানত বিমানবন্দর |

## Line 2 (City Gate → Shaheed Bashiruzzaman Sq.)
| Station ID | বাংলা নাম |
| --- | --- |
| `citygate` | সিটি গেট |
| `akkhan` | এ.কে. খান |
| `nimtoli` | নিমতলী |
| `sadarghat` | সদরঘাট |
| `firingibazar` | ফিরিঙ্গি বাজার |
| `bashiruzzaman` | বশিরুজ্জামান চত্বর |

## Line 3 (Oxygen → Firingi Bazar)
(`firingi_l3` reuses `firingibazar` clips automatically.)
| Station ID | বাংলা নাম |
| --- | --- |
| `oxygen` | অক্সিজেন |
| `muradpur` | মুরাদপুর |
| `panchlaish` | পাঁচলাইশ |
| `anderkilla` | আন্দরকিল্লা |
| `kotwali` | কোতোয়ালী |
