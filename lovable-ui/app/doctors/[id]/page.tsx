"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Navbar from "@/components/Navbar";

interface Doctor {
  id: number;
  name: string;
  specialty: string;
  rating: number;
  experience: string;
  availability: string;
  location: string;
  image: string;
  education: string[];
  certifications: string[];
  languages: string[];
  bio: string;
  specializations: string[];
  consultationFee: number;
  reviewCount: number;
  acceptedInsurance: string[];
  awards: string[];
  publications: number;
  procedures: string[];
  workingHours: {
    [key: string]: string;
  };
  nextAvailableSlot: string;
  hospitalAffiliations: string[];
}

const doctorData: Doctor[] = [
  {
    id: 1,
    name: 'Dr. Sarah Johnson',
    specialty: 'Cardiologist',
    rating: 4.8,
    experience: '15 years',
    availability: 'Available Now',
    location: 'New York Medical Center',
    image: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - Harvard Medical School',
      'Residency - Johns Hopkins Hospital',
      'Fellowship - Mayo Clinic Cardiology'
    ],
    certifications: [
      'Board Certified in Cardiology',
      'Advanced Cardiac Life Support (ACLS)',
      'Echocardiography Certification',
      'Nuclear Cardiology Certification'
    ],
    languages: ['English', 'Spanish', 'French'],
    bio: 'Dr. Sarah Johnson is a renowned cardiologist with over 15 years of experience in treating complex cardiovascular conditions. She specializes in interventional cardiology and has performed over 2,000 successful cardiac procedures. Dr. Johnson is passionate about preventive cardiology and patient education.',
    specializations: [
      'Interventional Cardiology',
      'Heart Failure Management',
      'Preventive Cardiology',
      'Cardiac Catheterization',
      'Angioplasty',
      'Stent Placement'
    ],
    consultationFee: 350,
    reviewCount: 847,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Cigna',
      'UnitedHealthcare',
      'Medicare',
      'Medicaid'
    ],
    awards: [
      'Top Doctor in Cardiology 2023',
      'Excellence in Patient Care Award',
      'Outstanding Research in Cardiovascular Medicine',
      'Humanitarian Award for Community Service'
    ],
    publications: 47,
    procedures: [
      'Coronary Angioplasty',
      'Cardiac Catheterization',
      'Echocardiography',
      'Stress Testing',
      'Holter Monitor Placement',
      'Pacemaker Implantation'
    ],
    workingHours: {
      Monday: '8:00 AM - 6:00 PM',
      Tuesday: '8:00 AM - 6:00 PM',
      Wednesday: '8:00 AM - 5:00 PM',
      Thursday: '8:00 AM - 6:00 PM',
      Friday: '8:00 AM - 4:00 PM',
      Saturday: '9:00 AM - 2:00 PM',
      Sunday: 'Closed'
    },
    nextAvailableSlot: 'Today at 2:30 PM',
    hospitalAffiliations: [
      'New York Medical Center',
      'Mount Sinai Hospital',
      'Lenox Hill Hospital'
    ]
  },
  {
    id: 2,
    name: 'Dr. Michael Chen',
    specialty: 'Dermatologist',
    rating: 4.9,
    experience: '12 years',
    availability: 'Available in 30 min',
    location: 'Downtown Clinic',
    image: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - Stanford University School of Medicine',
      'Residency - UCSF Dermatology',
      'Fellowship - Memorial Sloan Kettering Cancer Center'
    ],
    certifications: [
      'Board Certified in Dermatology',
      'Mohs Surgery Certification',
      'Dermatopathology Board Certification',
      'Cosmetic Dermatology Certification'
    ],
    languages: ['English', 'Mandarin', 'Cantonese'],
    bio: 'Dr. Michael Chen is a highly skilled dermatologist specializing in both medical and cosmetic dermatology. With expertise in skin cancer detection and advanced dermatological procedures, he has helped thousands of patients achieve healthy, beautiful skin. Dr. Chen is known for his gentle approach and cutting-edge treatment methods.',
    specializations: [
      'Mohs Surgery',
      'Skin Cancer Treatment',
      'Cosmetic Dermatology',
      'Acne Treatment',
      'Psoriasis Management',
      'Anti-aging Treatments'
    ],
    consultationFee: 275,
    reviewCount: 1203,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Kaiser Permanente',
      'Humana',
      'Medicare',
      'Medicaid'
    ],
    awards: [
      'Best Dermatologist Award 2023',
      'Patient Choice Award',
      'Innovation in Dermatology Award',
      'Excellence in Cosmetic Procedures'
    ],
    publications: 28,
    procedures: [
      'Mohs Surgery',
      'Laser Therapy',
      'Chemical Peels',
      'Botox Injections',
      'Dermal Fillers',
      'Skin Biopsy'
    ],
    workingHours: {
      Monday: '9:00 AM - 5:00 PM',
      Tuesday: '9:00 AM - 5:00 PM',
      Wednesday: '9:00 AM - 7:00 PM',
      Thursday: '9:00 AM - 5:00 PM',
      Friday: '9:00 AM - 4:00 PM',
      Saturday: '10:00 AM - 3:00 PM',
      Sunday: 'Closed'
    },
    nextAvailableSlot: 'Today at 3:00 PM',
    hospitalAffiliations: [
      'Downtown Medical Center',
      'City General Hospital',
      'Dermatology Institute'
    ]
  },
  {
    id: 3,
    name: 'Dr. Emily Rodriguez',
    specialty: 'Pediatrician',
    rating: 4.7,
    experience: '18 years',
    availability: 'Available Tomorrow',
    location: "Children's Hospital",
    image: 'https://images.unsplash.com/photo-1594824447186-86c3eed5b7fe?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - Yale School of Medicine',
      'Residency - Children\'s Hospital of Philadelphia',
      'Fellowship - Boston Children\'s Hospital'
    ],
    certifications: [
      'Board Certified in Pediatrics',
      'Pediatric Advanced Life Support (PALS)',
      'Neonatal Resuscitation Program',
      'Adolescent Medicine Certification'
    ],
    languages: ['English', 'Spanish', 'Portuguese'],
    bio: 'Dr. Emily Rodriguez is a dedicated pediatrician with 18 years of experience caring for children from birth to young adulthood. She specializes in developmental pediatrics and has a special interest in childhood behavioral health. Dr. Rodriguez is known for her compassionate bedside manner and ability to connect with both children and their families.',
    specializations: [
      'Developmental Pediatrics',
      'Childhood Behavioral Health',
      'Newborn Care',
      'Adolescent Medicine',
      'Pediatric Nutrition',
      'Immunizations'
    ],
    consultationFee: 225,
    reviewCount: 956,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Cigna',
      'UnitedHealthcare',
      'CHIP',
      'Medicaid'
    ],
    awards: [
      'Pediatrician of the Year 2022',
      'Compassionate Care Award',
      'Excellence in Child Development',
      'Community Pediatric Service Award'
    ],
    publications: 19,
    procedures: [
      'Well-child Checkups',
      'Immunizations',
      'Developmental Screenings',
      'Behavioral Assessments',
      'Minor Procedures',
      'Newborn Care'
    ],
    workingHours: {
      Monday: '7:30 AM - 5:00 PM',
      Tuesday: '7:30 AM - 5:00 PM',
      Wednesday: '7:30 AM - 6:00 PM',
      Thursday: '7:30 AM - 5:00 PM',
      Friday: '7:30 AM - 4:00 PM',
      Saturday: '8:00 AM - 12:00 PM',
      Sunday: 'Closed'
    },
    nextAvailableSlot: 'Tomorrow at 9:00 AM',
    hospitalAffiliations: [
      'Children\'s Hospital',
      'Pediatric Medical Center',
      'Family Health Clinic'
    ]
  },
  {
    id: 4,
    name: 'Dr. David Thompson',
    specialty: 'Orthopedic Surgeon',
    rating: 4.6,
    experience: '20 years',
    availability: 'Available Now',
    location: 'Sports Medicine Center',
    image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - University of Pennsylvania School of Medicine',
      'Residency - Hospital for Special Surgery',
      'Fellowship - Andrews Sports Medicine & Orthopaedic Center'
    ],
    certifications: [
      'Board Certified in Orthopedic Surgery',
      'Sports Medicine Certification',
      'Arthroscopic Surgery Certification',
      'Joint Replacement Certification'
    ],
    languages: ['English', 'German'],
    bio: 'Dr. David Thompson is a leading orthopedic surgeon with 20 years of experience in sports medicine and joint replacement surgery. He has worked with professional athletes and weekend warriors alike, helping them return to their active lifestyles. Dr. Thompson is known for his innovative surgical techniques and comprehensive rehabilitation approach.',
    specializations: [
      'Sports Medicine',
      'Joint Replacement',
      'Arthroscopic Surgery',
      'Shoulder Surgery',
      'Knee Surgery',
      'Sports Injury Treatment'
    ],
    consultationFee: 425,
    reviewCount: 743,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Cigna',
      'UnitedHealthcare',
      'Workers\' Compensation',
      'Medicare'
    ],
    awards: [
      'Outstanding Orthopedic Surgeon 2023',
      'Sports Medicine Excellence Award',
      'Innovation in Joint Replacement',
      'Lifetime Achievement in Orthopedics'
    ],
    publications: 62,
    procedures: [
      'Knee Replacement',
      'Hip Replacement',
      'Arthroscopic Surgery',
      'ACL Reconstruction',
      'Rotator Cuff Repair',
      'Meniscus Repair'
    ],
    workingHours: {
      Monday: '6:00 AM - 4:00 PM',
      Tuesday: '6:00 AM - 4:00 PM',
      Wednesday: '6:00 AM - 6:00 PM',
      Thursday: '6:00 AM - 4:00 PM',
      Friday: '6:00 AM - 3:00 PM',
      Saturday: 'Surgery Only',
      Sunday: 'Closed'
    },
    nextAvailableSlot: 'Today at 4:15 PM',
    hospitalAffiliations: [
      'Sports Medicine Center',
      'Orthopedic Specialty Hospital',
      'Regional Medical Center'
    ]
  },
  {
    id: 5,
    name: 'Dr. Lisa Wang',
    specialty: 'Psychiatrist',
    rating: 4.9,
    experience: '14 years',
    availability: 'Available in 1 hour',
    location: 'Mental Health Institute',
    image: 'https://images.unsplash.com/photo-1594824447186-86c3eed5b7fe?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - UCLA David Geffen School of Medicine',
      'Residency - McLean Hospital',
      'Fellowship - National Institute of Mental Health'
    ],
    certifications: [
      'Board Certified in Psychiatry',
      'Addiction Medicine Certification',
      'Child and Adolescent Psychiatry',
      'Psychopharmacology Certification'
    ],
    languages: ['English', 'Mandarin', 'Korean'],
    bio: 'Dr. Lisa Wang is a compassionate psychiatrist with 14 years of experience in treating a wide range of mental health conditions. She specializes in anxiety disorders, depression, and addiction medicine. Dr. Wang believes in a holistic approach to mental health, combining medication management with therapy and lifestyle interventions.',
    specializations: [
      'Anxiety Disorders',
      'Depression Treatment',
      'Addiction Medicine',
      'ADHD Management',
      'Bipolar Disorder',
      'PTSD Treatment'
    ],
    consultationFee: 295,
    reviewCount: 1156,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Cigna',
      'UnitedHealthcare',
      'Medicare',
      'Most Major Insurance Plans'
    ],
    awards: [
      'Excellence in Mental Health Care 2023',
      'Compassionate Psychiatrist Award',
      'Innovation in Addiction Treatment',
      'Patient Advocacy Award'
    ],
    publications: 34,
    procedures: [
      'Psychiatric Evaluations',
      'Medication Management',
      'Psychotherapy',
      'Cognitive Behavioral Therapy',
      'Addiction Counseling',
      'Crisis Intervention'
    ],
    workingHours: {
      Monday: '9:00 AM - 6:00 PM',
      Tuesday: '9:00 AM - 6:00 PM',
      Wednesday: '9:00 AM - 8:00 PM',
      Thursday: '9:00 AM - 6:00 PM',
      Friday: '9:00 AM - 5:00 PM',
      Saturday: '10:00 AM - 4:00 PM',
      Sunday: 'Emergency Only'
    },
    nextAvailableSlot: 'Today at 5:00 PM',
    hospitalAffiliations: [
      'Mental Health Institute',
      'Behavioral Health Center',
      'Community Mental Health Clinic'
    ]
  },
  {
    id: 6,
    name: 'Dr. Robert Davis',
    specialty: 'General Practitioner',
    rating: 4.5,
    experience: '22 years',
    availability: 'Available Now',
    location: 'Community Health Center',
    image: 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?w=300&h=300&fit=crop&crop=face',
    education: [
      'MD - University of Michigan Medical School',
      'Residency - University of Michigan Health System',
      'Additional Training in Preventive Medicine'
    ],
    certifications: [
      'Board Certified in Family Medicine',
      'Geriatric Medicine Certification',
      'Preventive Medicine Certification',
      'Point-of-Care Ultrasound Certification'
    ],
    languages: ['English', 'Italian'],
    bio: 'Dr. Robert Davis is an experienced family physician with 22 years of practice in comprehensive primary care. He has a special interest in preventive medicine and managing chronic conditions. Dr. Davis is known for his thorough approach to patient care and his ability to build long-term relationships with patients and their families.',
    specializations: [
      'Preventive Medicine',
      'Chronic Disease Management',
      'Geriatric Care',
      'Family Medicine',
      'Health Screenings',
      'Wellness Programs'
    ],
    consultationFee: 185,
    reviewCount: 1482,
    acceptedInsurance: [
      'Blue Cross Blue Shield',
      'Aetna',
      'Cigna',
      'UnitedHealthcare',
      'Medicare',
      'Medicaid',
      'Most Insurance Plans'
    ],
    awards: [
      'Family Physician of the Year 2022',
      'Excellence in Preventive Care',
      'Community Service Award',
      'Patient Satisfaction Excellence'
    ],
    publications: 15,
    procedures: [
      'Annual Physical Exams',
      'Health Screenings',
      'Vaccinations',
      'Minor Procedures',
      'Chronic Care Management',
      'Point-of-Care Testing'
    ],
    workingHours: {
      Monday: '8:00 AM - 5:00 PM',
      Tuesday: '8:00 AM - 5:00 PM',
      Wednesday: '8:00 AM - 7:00 PM',
      Thursday: '8:00 AM - 5:00 PM',
      Friday: '8:00 AM - 4:00 PM',
      Saturday: '9:00 AM - 1:00 PM',
      Sunday: 'Closed'
    },
    nextAvailableSlot: 'Today at 1:45 PM',
    hospitalAffiliations: [
      'Community Health Center',
      'Regional Medical Center',
      'Family Practice Network'
    ]
  }
];

export default function DoctorDetailPage() {
  const params = useParams();
  const doctorId = parseInt(params.id as string);
  const doctor = doctorData.find(d => d.id === doctorId);

  const [activeTab, setActiveTab] = useState('overview');

  if (!doctor) {
    return (
      <main className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Doctor Not Found</h1>
            <p className="text-gray-600 mb-4">The doctor you're looking for doesn't exist.</p>
            <Link href="/doctors" className="text-blue-600 hover:text-blue-800">
              ← Back to Doctors
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'experience', label: 'Experience' },
    { id: 'availability', label: 'Availability' },
    { id: 'reviews', label: 'Reviews' }
  ];

  return (
    <main className="min-h-screen bg-gray-50">
      <Navbar />

      <div className="container mx-auto px-4 py-8">
        {/* Back button */}
        <Link
          href="/doctors"
          className="inline-flex items-center text-blue-600 hover:text-blue-800 mb-6"
        >
          <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Doctors
        </Link>

        {/* Doctor Header */}
        <div className="bg-white rounded-xl shadow-lg p-8 mb-8">
          <div className="flex flex-col lg:flex-row gap-8">
            <div className="flex-shrink-0">
              <img
                src={doctor.image}
                alt={doctor.name}
                className="w-32 h-32 lg:w-48 lg:h-48 rounded-full object-cover mx-auto lg:mx-0"
              />
            </div>

            <div className="flex-1 text-center lg:text-left">
              <h1 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-2">{doctor.name}</h1>
              <p className="text-xl text-blue-600 font-semibold mb-4">{doctor.specialty}</p>

              <div className="flex flex-wrap justify-center lg:justify-start gap-4 mb-6">
                <div className="flex items-center text-gray-600">
                  <span className="text-yellow-500 mr-1">★</span>
                  <span className="font-bold">{doctor.rating}</span>
                  <span className="ml-1">({doctor.reviewCount} reviews)</span>
                </div>
                <div className="text-gray-600">
                  📍 {doctor.location}
                </div>
                <div className="text-gray-600">
                  🏥 {doctor.experience} experience
                </div>
              </div>

              <div className="flex flex-wrap justify-center lg:justify-start gap-3 mb-6">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                  doctor.availability === 'Available Now'
                    ? 'bg-green-100 text-green-800'
                    : 'bg-yellow-100 text-yellow-800'
                }`}>
                  {doctor.availability}
                </span>
                <span className="px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
                  ${doctor.consultationFee} consultation
                </span>
                <span className="px-3 py-1 rounded-full text-sm font-medium bg-purple-100 text-purple-800">
                  {doctor.publications} publications
                </span>
              </div>

              <button className="bg-blue-600 text-white px-8 py-3 rounded-lg hover:bg-blue-700 transition-colors font-semibold">
                Book Appointment - {doctor.nextAvailableSlot}
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white rounded-xl shadow-lg mb-8">
          <div className="border-b border-gray-200">
            <nav className="flex">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-4 px-6 font-medium text-sm border-b-2 transition-colors ${
                    activeTab === tab.id
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-8">
            {activeTab === 'overview' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-2xl font-bold text-gray-900 mb-4">About Dr. {doctor.name.split(' ')[1]}</h3>
                  <p className="text-gray-700 leading-relaxed">{doctor.bio}</p>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Specializations</h4>
                  <div className="flex flex-wrap gap-2">
                    {doctor.specializations.map((spec, index) => (
                      <span key={index} className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm">
                        {spec}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Languages</h4>
                  <div className="flex flex-wrap gap-2">
                    {doctor.languages.map((lang, index) => (
                      <span key={index} className="px-3 py-1 bg-green-50 text-green-700 rounded-full text-sm">
                        {lang}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Accepted Insurance</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {doctor.acceptedInsurance.map((insurance, index) => (
                      <div key={index} className="flex items-center text-sm text-gray-600">
                        <span className="w-2 h-2 bg-green-500 rounded-full mr-2"></span>
                        {insurance}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'experience' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-2xl font-bold text-gray-900 mb-4">Education</h3>
                  <div className="space-y-3">
                    {doctor.education.map((edu, index) => (
                      <div key={index} className="flex items-center text-gray-700">
                        <span className="w-2 h-2 bg-blue-500 rounded-full mr-3"></span>
                        {edu}
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Certifications</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {doctor.certifications.map((cert, index) => (
                      <div key={index} className="flex items-center p-3 bg-green-50 rounded-lg">
                        <span className="text-green-600 mr-2">✓</span>
                        <span className="text-gray-700">{cert}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Awards & Recognition</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {doctor.awards.map((award, index) => (
                      <div key={index} className="flex items-center p-3 bg-yellow-50 rounded-lg">
                        <span className="text-yellow-600 mr-2">🏆</span>
                        <span className="text-gray-700">{award}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Procedures & Services</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {doctor.procedures.map((procedure, index) => (
                      <div key={index} className="flex items-center text-sm text-gray-600">
                        <span className="w-2 h-2 bg-purple-500 rounded-full mr-2"></span>
                        {procedure}
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Hospital Affiliations</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {doctor.hospitalAffiliations.map((hospital, index) => (
                      <div key={index} className="flex items-center p-3 bg-blue-50 rounded-lg">
                        <span className="text-blue-600 mr-2">🏥</span>
                        <span className="text-gray-700">{hospital}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'availability' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-2xl font-bold text-gray-900 mb-4">Working Hours</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Object.entries(doctor.workingHours).map(([day, hours]) => (
                      <div key={day} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                        <span className="font-medium text-gray-900">{day}</span>
                        <span className="text-gray-600">{hours}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Next Available Appointment</h4>
                  <div className="bg-green-50 border border-green-200 rounded-lg p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-lg font-semibold text-green-800">{doctor.nextAvailableSlot}</p>
                        <p className="text-green-600">Consultation Fee: ${doctor.consultationFee}</p>
                      </div>
                      <button className="bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 transition-colors">
                        Book Now
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xl font-semibold text-gray-900 mb-4">Appointment Types</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 border border-gray-200 rounded-lg">
                      <h5 className="font-semibold text-gray-900 mb-2">In-Person Consultation</h5>
                      <p className="text-sm text-gray-600 mb-2">Face-to-face appointment at the clinic</p>
                      <p className="text-lg font-bold text-green-600">${doctor.consultationFee}</p>
                    </div>
                    <div className="p-4 border border-gray-200 rounded-lg">
                      <h5 className="font-semibold text-gray-900 mb-2">Video Consultation</h5>
                      <p className="text-sm text-gray-600 mb-2">Online consultation via video call</p>
                      <p className="text-lg font-bold text-blue-600">${Math.round(doctor.consultationFee * 0.8)}</p>
                    </div>
                    <div className="p-4 border border-gray-200 rounded-lg">
                      <h5 className="font-semibold text-gray-900 mb-2">Follow-up Visit</h5>
                      <p className="text-sm text-gray-600 mb-2">Follow-up appointment for existing patients</p>
                      <p className="text-lg font-bold text-purple-600">${Math.round(doctor.consultationFee * 0.6)}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'reviews' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-2xl font-bold text-gray-900 mb-4">Patient Reviews</h3>
                  <div className="bg-gray-50 rounded-lg p-6 mb-6">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="flex items-center mb-2">
                          <span className="text-4xl font-bold text-gray-900">{doctor.rating}</span>
                          <div className="ml-3">
                            <div className="flex text-yellow-500 text-xl">★★★★★</div>
                            <p className="text-sm text-gray-600">{doctor.reviewCount} total reviews</p>
                          </div>
                        </div>
                      </div>
                      <button className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors">
                        Write a Review
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="border border-gray-200 rounded-lg p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center text-white font-semibold">
                          JS
                        </div>
                        <div className="ml-3">
                          <p className="font-semibold text-gray-900">Jennifer Smith</p>
                          <div className="flex text-yellow-500">★★★★★</div>
                        </div>
                      </div>
                      <span className="text-sm text-gray-500">2 weeks ago</span>
                    </div>
                    <p className="text-gray-700">
                      "Dr. {doctor.name.split(' ')[1]} is exceptional! Very thorough examination and took time to explain everything.
                      The staff is also very friendly and professional. Highly recommend!"
                    </p>
                  </div>

                  <div className="border border-gray-200 rounded-lg p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center text-white font-semibold">
                          MJ
                        </div>
                        <div className="ml-3">
                          <p className="font-semibold text-gray-900">Michael Johnson</p>
                          <div className="flex text-yellow-500">★★★★★</div>
                        </div>
                      </div>
                      <span className="text-sm text-gray-500">1 month ago</span>
                    </div>
                    <p className="text-gray-700">
                      "Outstanding care and expertise. Dr. {doctor.name.split(' ')[1]} really knows their field and makes you feel comfortable.
                      The appointment booking process was smooth and efficient."
                    </p>
                  </div>

                  <div className="border border-gray-200 rounded-lg p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-10 h-10 bg-purple-500 rounded-full flex items-center justify-center text-white font-semibold">
                          SM
                        </div>
                        <div className="ml-3">
                          <p className="font-semibold text-gray-900">Sarah Martinez</p>
                          <div className="flex text-yellow-500">★★★★☆</div>
                        </div>
                      </div>
                      <span className="text-sm text-gray-500">1 month ago</span>
                    </div>
                    <p className="text-gray-700">
                      "Good doctor with solid experience. The wait time was a bit longer than expected, but the quality of care was worth it.
                      Very knowledgeable and patient with questions."
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}