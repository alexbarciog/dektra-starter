"use client";

import { useState } from "react";
import Link from "next/link";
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
}

export default function DoctorsPage() {
  const doctors: Doctor[] = [
    {
      id: 1,
      name: 'Dr. Sarah Johnson',
      specialty: 'Cardiologist',
      rating: 4.8,
      experience: '15 years',
      availability: 'Available Now',
      location: 'New York Medical Center',
      image: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&h=150&fit=crop&crop=face'
    },
    {
      id: 2,
      name: 'Dr. Michael Chen',
      specialty: 'Dermatologist',
      rating: 4.9,
      experience: '12 years',
      availability: 'Available in 30 min',
      location: 'Downtown Clinic',
      image: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=150&h=150&fit=crop&crop=face'
    },
    {
      id: 3,
      name: 'Dr. Emily Rodriguez',
      specialty: 'Pediatrician',
      rating: 4.7,
      experience: '18 years',
      availability: 'Available Tomorrow',
      location: "Children's Hospital",
      image: 'https://images.unsplash.com/photo-1594824447186-86c3eed5b7fe?w=150&h=150&fit=crop&crop=face'
    },
    {
      id: 4,
      name: 'Dr. David Thompson',
      specialty: 'Orthopedic Surgeon',
      rating: 4.6,
      experience: '20 years',
      availability: 'Available Now',
      location: 'Sports Medicine Center',
      image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&h=150&fit=crop&crop=face'
    },
    {
      id: 5,
      name: 'Dr. Lisa Wang',
      specialty: 'Psychiatrist',
      rating: 4.9,
      experience: '14 years',
      availability: 'Available in 1 hour',
      location: 'Mental Health Institute',
      image: 'https://images.unsplash.com/photo-1594824447186-86c3eed5b7fe?w=150&h=150&fit=crop&crop=face'
    },
    {
      id: 6,
      name: 'Dr. Robert Davis',
      specialty: 'General Practitioner',
      rating: 4.5,
      experience: '22 years',
      availability: 'Available Now',
      location: 'Community Health Center',
      image: 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?w=150&h=150&fit=crop&crop=face'
    }
  ];

  const [selectedSpecialty, setSelectedSpecialty] = useState('All');

  const specialties = ['All', ...Array.from(new Set(doctors.map(doctor => doctor.specialty)))];

  const filteredDoctors = selectedSpecialty === 'All'
    ? doctors
    : doctors.filter(doctor => doctor.specialty === selectedSpecialty);

  return (
    <main className="min-h-screen bg-gray-50">
      <Navbar />

      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Find Your Doctor</h1>
          <p className="text-gray-600">Book appointments with qualified healthcare professionals</p>
        </div>

        {/* Filter by specialty */}
        <div className="mb-8">
          <div className="flex flex-wrap gap-2">
            {specialties.map((specialty) => (
              <button
                key={specialty}
                onClick={() => setSelectedSpecialty(specialty)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                  selectedSpecialty === specialty
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-300'
                }`}
              >
                {specialty}
              </button>
            ))}
          </div>
        </div>

        {/* Doctors grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredDoctors.map((doctor) => (
            <Link
              key={doctor.id}
              href={`/doctors/${doctor.id}`}
              className="bg-white rounded-xl shadow-md hover:shadow-lg transition-shadow duration-300 overflow-hidden"
            >
              <div className="p-6">
                <div className="flex items-center mb-4">
                  <img
                    src={doctor.image}
                    alt={doctor.name}
                    className="w-16 h-16 rounded-full object-cover mr-4"
                  />
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">{doctor.name}</h3>
                    <p className="text-blue-600 font-medium">{doctor.specialty}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center text-sm text-gray-600">
                    <span className="text-yellow-500 mr-1">★</span>
                    <span className="font-medium">{doctor.rating}</span>
                    <span className="mx-2">•</span>
                    <span>{doctor.experience} experience</span>
                  </div>

                  <p className="text-sm text-gray-600">📍 {doctor.location}</p>

                  <div className="mt-3">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-xs font-medium ${
                        doctor.availability === 'Available Now'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}
                    >
                      {doctor.availability}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}