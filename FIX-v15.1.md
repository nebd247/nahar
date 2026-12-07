# Nahar Enterprise v15.1 — Firebase সিঙ্ক ফিক্স

## 🔴 যে সমস্যা ছিল

**লক্ষণ:** অ্যাপে ঢুকলে "☁️ ক্লাউড সংযুক্ত" (সবুজ) দেখায়, কিন্তু **Sync now** চাপলে লাল এরর আসে এবং অন্য ডিভাইসে ডাটা যায় না।

**আসল কারণ (৩টি):**

1. **Firebase Rules-এ পড়ার অনুমতি ছিল না।**
   সিঙ্কের সময় অ্যাপ ডাটা আপলোড করার পর ক্লাউড থেকে ডাটা **পড়ে** (`GET /nahar/{biz}/branches`)। কিন্তু `firebase-rules.json`-এ `.read` শুধু একেবারে শেষ রেকর্ড নোডে (`.../records/$col/$rec`) দেওয়া ছিল। Firebase-এ নিচের নোডে অনুমতি দিলে **তার উপরের প্যারেন্ট নোড পড়া যায় না** — তাই প্রতিবার `401 Permission denied` আসত।

2. **"Connected" ব্যাজ মিথ্যা ছিল।**
   অ্যাপ শুধু দেখত চারটি ফিল্ড (URL, API key, email, password) ভরা আছে কি না। লগইন/পারমিশন আসলে কাজ করছে কি না দেখত না। তাই কনফিগ থাকলেই সবুজ দেখাত।

3. **অটো-সিঙ্ক ছিল না।**
   শুধু "Sync now" চাপলে সিঙ্ক হত। তাই এক ডিভাইসে লেখা ডাটা অন্য ডিভাইসে নিজে থেকে যেত না।

---

## ✅ যা ঠিক করা হয়েছে

| # | ফিক্স | ফলাফল |
|---|---|---|
| ১ | `firebase-rules.json`-এ `nahar` লেভেলে `.read: "auth != null"` যোগ | প্যারেন্ট/কালেকশন পড়া এখন অনুমোদিত — pull আর ব্যর্থ হবে না |
| ২ | Firebase-এর আসল এরর মেসেজ দেখানো | "Permission denied — Rules Publish করুন" এরকম স্পষ্ট বার্তা |
| ৩ | টোকেন মেয়াদোত্তীর্ণ হলে অটো-রিফ্রেশ + একবার পুনঃচেষ্টা | পুরনো টোকেনে আটকে থাকবে না |
| ৪ | "Save & connect" এখন সত্যিকারের পড়ার পারমিশন টেস্ট করে | মিথ্যা "সংযুক্ত" আর দেখাবে না |
| ৫ | ব্যাজ বাস্তব অবস্থা দেখায় | সবুজ = সিঙ্ক সফল, লাল = সিঙ্ক ত্রুটি, হলুদ = কনফিগ হয়েছে কিন্তু সিঙ্ক হয়নি |
| ৬ | সেটিংস কার্ডে "শেষ ত্রুটি" দেখানো | সমস্যার কারণ সরাসরি দেখা যাবে |
| ৭ | অটো-সিঙ্ক: লোডে, অনলাইন হলে, প্রতি ১ মিনিটে, সেভের ৪ সেকেন্ড পর | ডিভাইসগুলো নিজে নিজেই মিলবে |
| ৮ | pull-এর পর পুনরায় আপলোড বন্ধ + অপরিবর্তিত রেকর্ডে no-op | ডাটা কোটা বাঁচবে, অসীম সিঙ্ক লুপ হবে না |
| ৯ | সার্ভিস ওয়ার্কার ক্যাশ `v9 → v10` | নতুন কোড নিশ্চিতভাবে লোড হবে |

---

## 📋 এখন আপনাকে যা করতে হবে (৩ ধাপ)

### ধাপ ১ — নতুন `index.html` বসান
এই ফোল্ডারের নতুন `index.html` (ও `sw.js`, `firebase-rules.json`) আপনার হোস্টিংয়ে (GitHub Pages / যেখানে আপলোড করেন) **আগেরগুলোর উপর Replace** করুন।

### ধাপ ২ — Firebase Rules অবশ্যই Publish করুন ⚠️ (সবচেয়ে জরুরি)
1. <https://console.firebase.google.com> → আপনার প্রজেক্ট
2. বাম মেনু → **Build → Realtime Database → Rules** ট্যাব
3. ভেতরের **সব মুছে ফেলুন**, তারপর `firebase-rules.json` ফাইলের **পুরো কনটেন্ট** পেস্ট করুন
4. **Publish** চাপুন

সঠিক rules-এর মূল অংশ:
```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "nahar": {
      ".read": "auth != null",
      "$biz": {
        "branches": {
          "$branch": {
            "records": {
              "$col": {
                "$rec": {
                  ".write": "auth != null",
                  ".validate": "newData.hasChild('id') || newData.child('deleted').val() === true"
                }
              }
            }
          }
        },
        "audit": {
          "$id": {
            ".write": "auth != null && (!data.exists() || newData.val() === data.val())",
            ".validate": "newData.hasChildren(['at', 'action'])"
          }
        },
        "devices": {
          "$dev": { ".write": "auth != null", ".validate": "newData.hasChild('id')" }
        },
        "meta": { ".write": "auth != null" }
      }
    }
  }
}
```

### ধাপ ৩ — পুরনো ক্যাশ পরিষ্কার করুন
- অ্যাপ বন্ধ করে আবার খুলুন।
- Chrome হলে: সেটিংস → Privacy → Clear browsing data → **Cached images and files**।
- অথবা অ্যাপের ভেতরে একবার **Settings → Cloud settings → Save & connect** চাপুন।

---

## 🔎 কীভাবে বুঝবেন সব ঠিক হয়েছে

1. **Settings → ☁️ Cloud Sync** কার্ডে ব্যাজ **সবুজ "ক্লাউড সংযুক্ত"** হবে।
2. **"শেষ সিঙ্ক"** সময় দেখাবে এবং **"আপলোডের অপেক্ষায়" = ০** হবে।
3. **Sync now** চাপলে সবুজ: `সিঙ্ক সম্পন্ন — X↑ Y↓`।
4. এক ফোনে একটি এন্ট্রি দিন → ৪ সেকেন্ড–১ মিনিটের মধ্যে অন্য ফোনে দেখা যাবে (অথবা অন্য ফোনে Sync now চাপুন)।

### যদি এখনো লাল এরর আসে
| এরর | কারণ | সমাধান |
|---|---|---|
| `Permission denied — Firebase Rules ঠিকমতো Publish হয়নি` | Rules পুরনো/লকড | ধাপ ২ আবার করুন |
| `Cloud email/password ভুল বা টোকেন মেয়াদোত্তীর্ণ` | Firebase Authentication-এর ইমেইল/পাসওয়ার্ড ভুল | Authentication → Users-এ ইউজার ঠিক করুন |
| `HTTP 404` | Database URL ভুল | Project settings → databaseURL হুবহু কপি করুন |
| `HTTP 400 / Could not parse` | URL-এ `https://` বা শেষে `/` আছে | শুধু `xxxxx-default-rtdb....firebasedatabase.app` দিন |

> ⚠️ মনে রাখবেন: অ্যাপে দেওয়া **Cloud account email/password** হলো Firebase Authentication-এর ইউজার — এটি আপনার অ্যাপের নিজের লগইন নয়। সব ডিভাইসে **একই** ক্লাউড অ্যাকাউন্ট ব্যবহার করতে হবে।

---

*Nahar Enterprise v15.1 · Firebase সিঙ্ক ফিক্স · ২০২৫*
